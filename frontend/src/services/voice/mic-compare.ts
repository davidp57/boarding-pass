// Comparaison des réglages du micro (`/diag-micro`, voir docs/architecture.md, « Réglages du
// micro »). La même phrase s'enregistre une fois par réglage ; chaque prise garde ce que le
// navigateur a vraiment appliqué, la mesure du fichier et ce que Whisper a compris.
// L'app, elle, garde `getUserMedia({ audio: true })` : rien ici ne change son réglage.

import { ApiError, asrApi, NetworkError } from '@/services/api'

import { lastRecording, lastStartError, startRecording, stopRecording } from './recorder'

/** Les trois traitements comparés, dans l'ordre où ils s'affichent. */
export const TREATMENTS = ['echoCancellation', 'noiseSuppression', 'autoGainControl'] as const
export type Treatment = (typeof TREATMENTS)[number]

export const TREATMENT_LABELS: Record<Treatment, string> = {
  echoCancellation: 'écho',
  noiseSuppression: 'bruit',
  autoGainControl: 'volume automatique',
}

export interface MicProfile {
  id: string
  title: string
  detail: string
  /** Ce qui est demandé à `getUserMedia` ; `true` est le réglage de l'app. */
  audio: true | MediaTrackConstraints
  /** Prise facultative : utile seulement si le navigateur sait régler ce traitement seul. */
  extra?: boolean
}

/** Phrase à dire à chaque prise : des sons aigus (s, th), les premiers perdus par un filtre. */
export const COMPARE_PHRASE = 'Excuse me, is this seat free?'

export const MIC_PROFILES: readonly MicProfile[] = [
  {
    id: 'app',
    title: "Réglage de l'app",
    detail: 'Le navigateur choisit seul ses traitements.',
    audio: true,
  },
  {
    id: 'brut',
    title: 'Sans aucun traitement',
    detail: "Sans annulation d'écho, sans réduction du bruit, sans volume automatique.",
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  },
  {
    id: 'sans-echo',
    title: "Sans l'annulation d'écho",
    detail: 'Les deux autres traitements restent demandés.',
    audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true },
    extra: true,
  },
  {
    id: 'sans-bruit',
    title: 'Sans la réduction du bruit',
    detail: 'Les deux autres traitements restent demandés.',
    audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true },
    extra: true,
  },
  {
    id: 'sans-volume',
    title: 'Sans le volume automatique',
    detail: 'Les deux autres traitements restent demandés.',
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
    extra: true,
  },
]

export interface MicTake {
  /** URL `blob:` de la prise, à libérer par `releaseTake`. */
  url: string
  blob: Blob
  /** Réglages que la piste dit appliquer (`track.getSettings()`). */
  settings: MediaTrackSettings
  durationMs: number
  /** Ce que Whisper a compris ; chaîne vide s'il n'a rien entendu, `null` avant sa réponse. */
  text: string | null
  /** La transcription a échoué : pourquoi. */
  error: string | null
}

let startedAt = 0
let settings: MediaTrackSettings = {}

/** Ouvre le micro avec ce réglage et enregistre. Rend la raison d'un échec, sinon `null`. */
export async function startTake(
  profile: MicProfile,
  onAutoStop: () => void,
): Promise<string | null> {
  settings = {}
  const started = await startRecording(
    onAutoStop,
    (stream) => {
      startedAt = performance.now()
      settings = stream.getAudioTracks()[0]?.getSettings() ?? {}
    },
    false,
    profile.audio,
  )
  if (started) return null
  return lastStartError() === 'not-allowed' ? 'micro refusé' : 'micro indisponible'
}

/** Arrête la prise en cours ; `null` si rien n'a été enregistré. */
export async function stopTake(): Promise<MicTake | null> {
  const durationMs = Math.round(performance.now() - startedAt)
  // La garde de durée a pu arrêter la prise d'elle-même : c'est alors la dernière gardée
  const recording = (await stopRecording()) ?? lastRecording()
  if (!recording) return null
  // Une URL à elle : l'enregistreur libère la sienne dès la prise suivante
  const url = URL.createObjectURL(recording.blob)
  return { url, blob: recording.blob, settings, durationMs, text: null, error: null }
}

/** Fait transcrire la prise par le serveur, quel que soit le réglage de reconnaissance. */
export async function transcribeTake(
  take: Pick<MicTake, 'blob'>,
): Promise<Pick<MicTake, 'text' | 'error'>> {
  try {
    const { alternatives } = await asrApi.recognize(take.blob)
    return { text: alternatives[0]?.trim() ?? '', error: null }
  } catch (error) {
    if (error instanceof ApiError) return { text: null, error: `erreur ${error.status}` }
    return { text: null, error: error instanceof NetworkError ? 'réseau absent' : 'échec' }
  }
}

export function releaseTake(take: Pick<MicTake, 'url'>): void {
  URL.revokeObjectURL(take.url)
}

/**
 * État d'un traitement d'après la piste. Un navigateur qui ne connaît pas un réglage l'ignore
 * sans erreur : il ne figure alors pas dans `getSettings()`, et la prise ne prouve rien sur lui.
 */
export function treatmentState(value: MediaTrackSettings, treatment: Treatment): string {
  const applied: unknown = (value as Record<string, unknown>)[treatment]
  if (applied === undefined) return 'non réglable'
  if (typeof applied === 'boolean') return applied ? 'oui' : 'non'
  return String(applied)
}

function french(value: number, digits: number): string {
  return value.toFixed(digits).replace('.', ',')
}

/** Une ligne par fait mesuré, pour l'écran et pour le journal. */
export function describeTake(take: MicTake): string[] {
  const seconds = take.durationMs / 1000
  const { sampleRate, channelCount } = take.settings
  const capture = [
    sampleRate === undefined ? null : `${french(sampleRate / 1000, 1)} kHz`,
    channelCount === undefined ? null : channelCount > 1 ? `${channelCount} canaux` : '1 canal',
  ].filter(Boolean)
  const lines = [
    `Appliqué : ${TREATMENTS.map((t) => `${TREATMENT_LABELS[t]} ${treatmentState(take.settings, t)}`).join(' · ')}`,
    `Durée : ${french(seconds, 1)} s`,
    `Format : ${take.blob.type || 'inconnu'}`,
    `Débit : ${seconds > 0 ? Math.round((take.blob.size * 8) / seconds / 1000) : 0} kbit/s (${Math.round(take.blob.size / 1000)} Ko)`,
  ]
  if (capture.length > 0) lines.splice(1, 0, `Capture : ${capture.join(', ')}`)
  return lines
}

/** Ce que Whisper a compris de la prise, en une ligne. */
export function heardLine(take: MicTake): string {
  if (take.error) return `Whisper : ${take.error}`
  if (take.text === null) return 'Whisper écoute…'
  return take.text ? `Whisper a compris : « ${take.text} »` : "Whisper n'a rien entendu"
}
