// Enregistrement de la voix de l'apprenant, pour qu'il se réécoute (voir docs/architecture.md,
// « Se réécouter »). L'enregistrement reste en mémoire, dans une URL `blob:`, et il est libéré
// dès qu'un autre le remplace. Avec la reconnaissance du navigateur, il ne quitte jamais le
// téléphone ; avec celle du serveur, ce même enregistrement part à `/api/asr` pour être transcrit.
// Avec le serveur, le flux du micro peut rester ouvert d'une tentative à l'autre (`keep`) : rouvrir
// le micro coûte 0,4 à 1 s sur iPhone, et le début de la phrase se perdait (voir « Micro gardé
// ouvert » dans docs/architecture.md).

export interface Recording {
  url: string
  blob: Blob
}

/** Durée maximale d'un enregistrement : au-delà, l'apprenant a oublié de l'arrêter. */
export const MAX_RECORDING_MS = 15_000
/**
 * Attente maximale de l'événement `stop` de l'enregistreur : au-delà, le micro est coupé quand
 * même et la tentative n'a pas d'enregistrement. Hors flux gardé (`keep`), aucune piste ne reste
 * ouverte entre deux tentatives.
 */
export const STOP_TIMEOUT_MS = 1000

interface Session {
  recorder: MediaRecorder
  stream: MediaStream
  chunks: Blob[]
  stopped: Promise<Recording | null>
  timer: ReturnType<typeof setTimeout>
}

let session: Session | null = null
// Flux du micro obtenus et pas encore relâchés
const held = new Set<MediaStream>()
let last: Recording | null = null
// Flux gardé ouvert entre les tentatives, et nombre de micros qui le retiennent
let kept: MediaStream | null = null
let retainers = 0
let listening = false
// Numéro de la dernière demande : un arrêt pendant l'autorisation du micro annule le départ
let generation = 0
// Pourquoi le dernier départ a échoué : micro refusé, ou absent et occupé
let startError: 'not-allowed' | 'audio-capture' | null = null

/** Pourquoi le dernier `startRecording` a rendu faux, quand c'est le micro qui a manqué. */
export function lastStartError(): 'not-allowed' | 'audio-capture' | null {
  return startError
}

export function isRecordingAvailable(): boolean {
  return (
    typeof globalThis.MediaRecorder !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function'
  )
}

/** Le dernier enregistrement, s'il en reste un. */
export function lastRecording(): Recording | null {
  return last
}

/** Libère le dernier enregistrement. */
export function discardRecording(): void {
  if (last) URL.revokeObjectURL(last.url)
  last = null
}

/**
 * Le flux gardé est encore utilisable : une piste vivante et pas rendue muette par le système
 * (iOS la laisse `live` mais `muted` après un appel ou quand une autre app prend le micro).
 */
function keptAlive(): boolean {
  return (
    kept !== null && kept.getTracks().some((track) => track.readyState === 'live' && !track.muted)
  )
}

/**
 * Un micro de l'interface s'installe : le flux gardé pourra servir à ses tentatives. Rend de
 * quoi le relâcher ; le dernier relâché coupe le flux gardé. Le flux s'ouvre au premier
 * enregistrement demandé avec `keep`, pas ici : pas de témoin d'enregistrement sans appui.
 */
export function retainMic(): () => void {
  retainers++
  watchPage()
  let released = false
  return () => {
    if (released) return
    released = true
    retainers--
    if (retainers <= 0) {
      retainers = 0
      releaseKeptStream()
    }
  }
}

/** Coupe le flux gardé (l'enregistrement en cours, s'il y en a un, s'arrête avec lui). */
export function releaseKeptStream(): void {
  const stream = kept
  kept = null
  if (stream) releaseStream(stream)
}

/** Le flux gardé ne survit ni à l'arrière-plan ni à la sortie de la page. */
function watchPage(): void {
  if (listening || typeof document === 'undefined') return
  listening = true
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') releaseKeptStream()
  })
  globalThis.addEventListener?.('pagehide', releaseKeptStream)
}

/** Pour les tests : aucun micro retenu, flux gardé coupé. */
export function resetMicHold(): void {
  retainers = 0
  releaseKeptStream()
}

/** Flux gardé ouvert (page de diagnostic, tests). */
export function hasKeptStream(): boolean {
  return keptAlive()
}

/**
 * Commence à enregistrer. Rend faux si le navigateur ne sait pas enregistrer ou si le micro
 * est refusé : la reconnaissance, elle, continue sans enregistrement.
 * L'enregistrement précédent est libéré. `onAutoStop` est appelé quand la garde de durée
 * arrête l'enregistrement d'elle-même : l'interface sait alors que le micro est coupé.
 * `onStream` reçoit le flux du micro dès qu'il est ouvert (mesure du niveau sonore).
 * Avec `keep`, l'enregistrement part sur le flux gardé s'il est ouvert, et le flux ouvert ici
 * devient le flux gardé, sans être coupé à la fin de la tentative (voir `retainMic`).
 * `audio` demande un réglage du micro : seule la page de diagnostic s'en sert (`mic-compare.ts`).
 */
export async function startRecording(
  onAutoStop?: () => void,
  onStream?: (stream: MediaStream) => void,
  keep = false,
  audio: true | MediaTrackConstraints = true,
): Promise<boolean> {
  startError = null
  if (!isRecordingAvailable()) return false
  // Le numéro se prend avant toute attente : un arrêt demandé pendant l'une d'elles l'emporte
  const mine = ++generation
  discardRecording()
  await dropSession()
  if (mine !== generation) return false
  // Un flux gardé mort (coupé par le système) ne sert plus ; sans `keep` (reconnaissance du
  // navigateur), aucune piste ne doit rester ouverte à côté de l'écoute
  if (kept && (!keep || !keptAlive())) releaseKeptStream()
  const reuse = keep && kept !== null
  let stream: MediaStream
  if (reuse) {
    stream = kept!
  } else {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio })
    } catch (error) {
      const name = error instanceof Error ? error.name : ''
      startError =
        name === 'NotAllowedError' || name === 'SecurityError' ? 'not-allowed' : 'audio-capture'
      return false
    }
    held.add(stream)
    // Un arrêt, ou une autre demande, a pu passer pendant l'autorisation du micro : ce flux-là
    // est coupé, et seule la demande en cours peut devenir le flux gardé (sinon deux ouvertures
    // qui se croisent laisseraient la première ouverte, hors de toute prise)
    if (mine !== generation) {
      releaseStream(stream)
      return false
    }
    if (keep && retainers > 0) kept = stream
  }
  // Coupe le flux de la tentative, sauf s'il est gardé
  const release = () => {
    if (kept !== stream) releaseStream(stream)
  }
  let recorder: MediaRecorder
  try {
    recorder = new MediaRecorder(stream)
  } catch {
    release()
    return false
  }
  const chunks: Blob[] = []
  recorder.addEventListener('dataavailable', (event) => {
    if (event.data.size > 0) chunks.push(event.data)
  })
  const stopped = new Promise<Recording | null>((resolve) => {
    // Un enregistreur en erreur s'arrête aussi : le micro se coupe
    recorder.addEventListener('error', release)
    recorder.addEventListener('stop', () => {
      release()
      if (chunks.length === 0) {
        resolve(null)
        return
      }
      const blob = new Blob(chunks, { type: recorder.mimeType || chunks[0]!.type })
      resolve({ blob, url: URL.createObjectURL(blob) })
    })
  })
  const timer = setTimeout(() => {
    void stopRecording().then(() => onAutoStop?.())
  }, MAX_RECORDING_MS)
  session = { recorder, stream, chunks, stopped, timer }
  try {
    recorder.start()
  } catch {
    clearTimeout(timer)
    session = null
    release()
    return false
  }
  onStream?.(stream)
  return true
}

/**
 * Arrête l'enregistrement en cours et le garde comme dernier enregistrement.
 * Rend null s'il n'y avait rien en cours (départ annulé, micro refusé) : un arrêt par la garde
 * de durée se relit par `lastRecording()`.
 */
export async function stopRecording(): Promise<Recording | null> {
  generation++
  const current = session
  if (!current) return null
  session = null
  const recording = await endSession(current)
  discardRecording()
  last = recording
  return recording
}

/** Arrête l'enregistrement en cours sans le garder. */
export async function cancelRecording(): Promise<void> {
  generation++
  await dropSession()
}

async function dropSession(): Promise<void> {
  const current = session
  if (!current) return
  session = null
  const recording = await endSession(current)
  if (recording) URL.revokeObjectURL(recording.url)
}

/**
 * Arrête l'enregistreur et coupe le micro, même si l'enregistreur n'émet jamais `stop`
 * (au plus `STOP_TIMEOUT_MS`) ou refuse de s'arrêter.
 */
async function endSession(current: Session): Promise<Recording | null> {
  clearTimeout(current.timer)
  try {
    if (current.recorder.state !== 'inactive') current.recorder.stop()
  } catch {
    // Enregistreur déjà hors d'usage : seul le micro reste à couper
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<'late'>(
    (resolve) => (timer = setTimeout(() => resolve('late'), STOP_TIMEOUT_MS)),
  )
  const recording = await Promise.race([current.stopped, late])
  clearTimeout(timer)
  if (current.stream !== kept) releaseStream(current.stream)
  if (recording !== 'late') return recording
  // Un enregistrement qui arrive après coup ne sert plus : on le libère
  void current.stopped.then((value) => value && URL.revokeObjectURL(value.url))
  return null
}

export function isRecording(): boolean {
  return session !== null
}

/** Nombre de pistes du micro encore ouvertes par l'enregistreur, flux gardé compris (diagnostic, tests). */
export function openTrackCount(): number {
  let count = 0
  for (const stream of held) {
    for (const track of stream.getTracks()) if (track.readyState !== 'ended') count++
  }
  return count
}

/** Coupe le micro : sans ça, le navigateur garde son témoin d'enregistrement allumé. */
function releaseStream(stream: MediaStream): void {
  held.delete(stream)
  for (const track of stream.getTracks()) track.stop()
}
