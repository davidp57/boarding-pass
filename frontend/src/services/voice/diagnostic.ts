// Essais de la page de diagnostic du micro (`/diag-micro`, voir docs/architecture.md,
// « Limites connues des navigateurs »). Chaque étape part d'un geste de l'apprenant, comme dans
// l'app : la page mesure ce que le navigateur fait vraiment entre deux écoutes, événement par
// événement, et l'état des pistes du micro.

import { themes } from '@/content/themes'

import { AsrError, isListeningOpen, listen, type AsrEvent, type ListenOptions } from './asr'
import { audioUrl, loadAudioIndex, playAudio, themeSpeechKeys } from './audio'
import { openTrackCount, startRecording, stopRecording } from './recorder'
import { speak } from './tts'

/**
 * - `listen` : une écoute, comme le micro de l'app.
 * - `record` : une écoute avec l'enregistreur de « Moi », comme le micro de l'app.
 * - `cut` : une écoute coupée par `stop()` dès la fin de la parole (réglage d'avant le correctif).
 * - `primer` : une voix muette (volume 0) juste avant l'écoute, contournement proposé sur le
 *   bug WebKit 321436.
 * - `play` : un fichier audio d'un thème, joué jusqu'au bout.
 * - `server` : une écoute par le serveur (enregistrement envoyé à `/api/asr`), quel que soit le
 *   réglage. Les autres écoutes passent toujours par la reconnaissance du navigateur.
 */
export type StepKind = 'listen' | 'record' | 'cut' | 'primer' | 'play' | 'server'

export interface DiagStep {
  kind: StepKind
  /** Mot à dire, pour une écoute. */
  word?: string
}

export interface DiagEssay {
  id: string
  title: string
  detail: string
  steps: DiagStep[]
  /** Essai de comparaison, hors des quatre demandés. */
  extra?: boolean
}

export interface StepOutcome {
  /** Le navigateur a rendu du texte (provisoire ou final). */
  heard: boolean
  text: string | null
  /** Code d'erreur de la reconnaissance ou de la lecture. */
  error: string | null
  /** Écoute par le serveur : durée de l'aller-retour de l'envoi, en ms. */
  roundTripMs?: number
}

export type Verdict = 'pending' | 'ok' | 'ko'

const listenStep = (word: string, kind: StepKind = 'listen'): DiagStep => ({ kind, word })

export const ESSAYS: DiagEssay[] = [
  {
    id: 'deux',
    title: 'Deux écoutes de suite',
    detail: 'Dis le mot, attends la fin, puis recommence.',
    steps: [listenStep('hello'), listenStep('workout')],
  },
  {
    id: 'audio',
    title: 'Une écoute après un audio',
    detail: "Écoute la phrase jusqu'au bout, puis dis le mot.",
    steps: [{ kind: 'play' }, listenStep('workout')],
  },
  {
    id: 'enregistreur',
    title: "Une écoute avec l'enregistreur, puis une sans",
    detail: "La première enregistre aussi ta voix, comme « Moi » dans l'app.",
    steps: [listenStep('hello', 'record'), listenStep('workout')],
  },
  {
    id: 'meme-mot',
    title: 'Trois écoutes sur le même mot',
    detail: 'Dis trois fois le même mot, une écoute à chaque fois.',
    steps: [listenStep('workout'), listenStep('workout'), listenStep('workout')],
  },
  {
    id: 'serveur',
    title: 'Trois écoutes par le serveur',
    detail:
      'Dis le mot, puis touche « Envoyer » : le téléphone envoie ta voix au serveur, qui la transcrit. Sans appui, l’envoi part au bout de 10 s.',
    steps: [
      listenStep('workout', 'server'),
      listenStep('workout', 'server'),
      listenStep('workout', 'server'),
    ],
  },
  {
    id: 'coupe',
    title: 'Trois écoutes coupées dès la fin de la parole',
    detail: "Le réglage d'avant le correctif, pour comparer.",
    steps: [
      listenStep('workout', 'cut'),
      listenStep('workout', 'cut'),
      listenStep('workout', 'cut'),
    ],
    extra: true,
  },
  {
    id: 'amorce',
    title: "Trois écoutes précédées d'une voix muette",
    detail: 'Une voix à volume nul juste avant chaque écoute : un contournement connu sur iOS.',
    steps: [
      listenStep('workout', 'primer'),
      listenStep('workout', 'primer'),
      listenStep('workout', 'primer'),
    ],
    extra: true,
  },
]

/** Une étape est une écoute (elle compte dans le verdict de l'essai). */
export function isListenStep(step: DiagStep): boolean {
  return step.kind !== 'play'
}

/** Verdict d'un essai : réussi quand chaque écoute a reçu du texte. */
export function essayVerdict(essay: DiagEssay, outcomes: readonly StepOutcome[]): Verdict {
  const listens = essay.steps
    .map((step, i) => ({ step, outcome: outcomes[i] }))
    .filter(({ step }) => isListenStep(step))
  if (listens.some(({ outcome }) => outcome && !outcome.heard)) return 'ko'
  if (listens.some(({ outcome }) => !outcome)) return 'pending'
  return 'ok'
}

/** Écoutes entendues et écoutes faites d'un essai. */
export function heardCount(
  essay: DiagEssay,
  outcomes: readonly StepOutcome[],
): { heard: number; total: number } {
  let heard = 0
  let total = 0
  essay.steps.forEach((step, i) => {
    if (!isListenStep(step)) return
    total++
    if (outcomes[i]?.heard) heard++
  })
  return { heard, total }
}

export type Log = (text: string) => void

const PRIMER_END_TIMEOUT_MS = 3000
/** Pause entre la fin de la voix muette et l'écoute (mesurée par un rapporteur du bug WebKit). */
const PRIMER_PAUSE_MS = 400

/**
 * Joue l'étape `step`. À appeler directement depuis le geste : l'écoute ou la lecture part
 * avant toute attente (sauf l'étape `primer`, qui écoute après la voix muette).
 */
export function runStep(step: DiagStep, log: Log): Promise<StepOutcome> {
  if (step.kind === 'play') return playSample(log)
  log(`écoute précédente encore ouverte : ${isListeningOpen() ? 'oui' : 'non'}`)
  log(`pistes du micro ouvertes : ${openTrackCount()}`)
  if (step.kind === 'primer') return primeThenListen(log)
  return listenStepNow(step, log)
}

async function listenStepNow(step: DiagStep, log: Log): Promise<StepOutcome> {
  let roundTripMs: number | undefined
  const options: ListenOptions = {
    onEvent: (event) => {
      if (event.ms !== undefined) roundTripMs = event.ms
      log(describe(event))
    },
    speechEndGraceMs: step.kind === 'cut' ? 0 : undefined,
    strategy: step.kind === 'server' ? 'server' : 'browser',
  }
  // La reconnaissance part d'abord, dans le geste ; l'enregistreur suit (comme le micro de l'app)
  const listening = listen(options)
  let recording: Promise<boolean> | null = null
  if (step.kind === 'record') {
    recording = startRecording()
    void recording.then((ok) => log(ok ? 'enregistreur démarré' : 'enregistreur refusé'))
  }
  let outcome: StepOutcome
  try {
    const alternatives = await listening
    outcome = { heard: true, text: alternatives[0] ?? '', error: null, roundTripMs }
  } catch (error) {
    const code = error instanceof AsrError ? error.code : 'other'
    outcome = { heard: false, text: null, error: code, roundTripMs }
  }
  if (recording) {
    await recording
    const kept = await stopRecording()
    log(kept ? 'enregistreur arrêté, voix gardée' : 'enregistreur arrêté, rien gardé')
  }
  log(`pistes du micro ouvertes : ${openTrackCount()}`)
  return outcome
}

async function primeThenListen(log: Log): Promise<StepOutcome> {
  const synth = globalThis.speechSynthesis
  const Utterance = globalThis.SpeechSynthesisUtterance
  if (synth && Utterance) {
    const utterance = new Utterance('ready')
    utterance.volume = 0
    utterance.lang = 'en-US'
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, PRIMER_END_TIMEOUT_MS)
      const done = () => {
        clearTimeout(timer)
        resolve()
      }
      utterance.onend = done
      utterance.onerror = done
      synth.speak(utterance)
    })
    log('voix muette finie')
    await new Promise((resolve) => setTimeout(resolve, PRIMER_PAUSE_MS))
  } else log('pas de synthèse vocale : écoute sans voix muette')
  return listenStepNow({ kind: 'primer' }, log)
}

async function playSample(log: Log): Promise<StepOutcome> {
  const text = sampleText()
  const url = text ? audioUrl(text, 'en-US') : null
  try {
    if (url) {
      log(`lecture du fichier : « ${text} »`)
      await playAudio(url)
    } else {
      log('pas de fichier audio : lecture par la synthèse du navigateur')
      await speak('Good morning, how are you?', { accent: 'en-US' })
    }
    log('lecture finie')
    return { heard: true, text, error: null }
  } catch (error) {
    const code = error instanceof Error ? error.message : 'échec'
    log(`lecture en échec : ${code}`)
    return { heard: false, text, error: code }
  }
}

/** Le premier texte d'un thème qui a son fichier audio. */
function sampleText(): string | null {
  for (const theme of themes) {
    for (const text of themeSpeechKeys(theme)) if (audioUrl(text, 'en-US')) return text
  }
  return null
}

/** Charge l'index des fichiers audio, pour l'essai « après un audio ». */
export function prepareDiagnostic(): Promise<boolean> {
  return loadAudioIndex()
}

function describe(event: AsrEvent): string {
  const trip = event.ms === undefined ? '' : ` (aller-retour ${event.ms} ms)`
  if (event.name === 'result') return `result « ${event.detail ?? ''} »${trip}`
  if (event.name === 'error') return `error ${event.detail ?? ''}${trip}`
  return event.name
}
