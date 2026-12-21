// Enregistrement de la voix de l'apprenant, pour qu'il se réécoute (voir docs/architecture.md,
// « Se réécouter »). L'enregistrement reste en mémoire, dans une URL `blob:`, et il est libéré
// dès qu'un autre le remplace. Avec la reconnaissance du navigateur, il ne quitte jamais le
// téléphone ; avec celle du serveur, ce même enregistrement part à `/api/asr` pour être transcrit.

export interface Recording {
  url: string
  blob: Blob
}

/** Durée maximale d'un enregistrement : au-delà, l'apprenant a oublié de l'arrêter. */
export const MAX_RECORDING_MS = 15_000
/**
 * Attente maximale de l'événement `stop` de l'enregistreur : au-delà, le micro est coupé quand
 * même et la tentative n'a pas d'enregistrement. Aucune piste ne reste ouverte entre deux tentatives.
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
 * Commence à enregistrer. Rend faux si le navigateur ne sait pas enregistrer ou si le micro
 * est refusé : la reconnaissance, elle, continue sans enregistrement.
 * L'enregistrement précédent est libéré. `onAutoStop` est appelé quand la garde de durée
 * arrête l'enregistrement d'elle-même : l'interface sait alors que le micro est coupé.
 * `onStream` reçoit le flux du micro dès qu'il est ouvert (mesure du niveau sonore).
 */
export async function startRecording(
  onAutoStop?: () => void,
  onStream?: (stream: MediaStream) => void,
): Promise<boolean> {
  startError = null
  if (!isRecordingAvailable()) return false
  // Le numéro se prend avant toute attente : un arrêt demandé pendant l'une d'elles l'emporte
  const mine = ++generation
  discardRecording()
  await dropSession()
  if (mine !== generation) return false
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  } catch (error) {
    const name = error instanceof Error ? error.name : ''
    startError =
      name === 'NotAllowedError' || name === 'SecurityError' ? 'not-allowed' : 'audio-capture'
    return false
  }
  // Un arrêt, ou une autre demande, a pu passer pendant l'autorisation du micro
  held.add(stream)
  if (mine !== generation) {
    releaseStream(stream)
    return false
  }
  let recorder: MediaRecorder
  try {
    recorder = new MediaRecorder(stream)
  } catch {
    releaseStream(stream)
    return false
  }
  const chunks: Blob[] = []
  recorder.addEventListener('dataavailable', (event) => {
    if (event.data.size > 0) chunks.push(event.data)
  })
  const stopped = new Promise<Recording | null>((resolve) => {
    // Un enregistreur en erreur s'arrête aussi : le micro se coupe
    recorder.addEventListener('error', () => releaseStream(stream))
    recorder.addEventListener('stop', () => {
      releaseStream(stream)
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
    releaseStream(stream)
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
  releaseStream(current.stream)
  if (recording !== 'late') return recording
  // Un enregistrement qui arrive après coup ne sert plus : on le libère
  void current.stopped.then((value) => value && URL.revokeObjectURL(value.url))
  return null
}

export function isRecording(): boolean {
  return session !== null
}

/** Nombre de pistes du micro encore ouvertes par l'enregistreur (page de diagnostic, tests). */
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
