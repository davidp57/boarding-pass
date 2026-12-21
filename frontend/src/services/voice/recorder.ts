// Enregistrement de la voix de l'apprenant, pour qu'il se réécoute (voir docs/architecture.md,
// « Se réécouter »). L'enregistrement reste en mémoire, dans une URL `blob:` : il n'est jamais
// envoyé au serveur, et il est libéré dès qu'un autre le remplace.

export interface Recording {
  url: string
  blob: Blob
}

/** Durée maximale d'un enregistrement : au-delà, l'apprenant a oublié de l'arrêter. */
export const MAX_RECORDING_MS = 15_000

interface Session {
  recorder: MediaRecorder
  stream: MediaStream
  chunks: Blob[]
  stopped: Promise<Recording | null>
  timer: ReturnType<typeof setTimeout>
}

let session: Session | null = null
let last: Recording | null = null
// Numéro de la dernière demande : un arrêt pendant l'autorisation du micro annule le départ
let generation = 0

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
 */
export async function startRecording(onAutoStop?: () => void): Promise<boolean> {
  if (!isRecordingAvailable()) return false
  // Le numéro se prend avant toute attente : un arrêt demandé pendant l'une d'elles l'emporte
  const mine = ++generation
  discardRecording()
  await dropSession()
  if (mine !== generation) return false
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  } catch {
    return false
  }
  // Un arrêt, ou une autre demande, a pu passer pendant l'autorisation du micro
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
  clearTimeout(current.timer)
  if (current.recorder.state !== 'inactive') current.recorder.stop()
  const recording = await current.stopped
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
  clearTimeout(current.timer)
  if (current.recorder.state !== 'inactive') current.recorder.stop()
  const recording = await current.stopped
  if (recording) URL.revokeObjectURL(recording.url)
}

export function isRecording(): boolean {
  return session !== null
}

/** Coupe le micro : sans ça, le navigateur garde son témoin d'enregistrement allumé. */
function releaseStream(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop()
}
