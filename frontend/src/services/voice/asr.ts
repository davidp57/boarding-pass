// Reconnaissance vocale (voir docs/architecture.md, « Vérification vocale » et
// « Limites connues des navigateurs »). Écoute une phrase et la compare à la phrase attendue.

import { matchUtterance, type MatchResult } from '@/core/match'

import {
  recordFailure,
  recordMicUnavailable,
  recordNetworkError,
  recordPermissionDenied,
  recordSuccess,
  setAvailability,
} from './state'
import { isTtsAvailable } from './tts'

export const ASR_LANG = 'en-US'
export const MAX_ALTERNATIVES = 5
/** Durée maximale d'une écoute, silence compris, comptée dès que le micro capte. */
export const LISTEN_TIMEOUT_MS = 10_000
/** Attente maximale avant que le micro capte : laisse le temps de répondre à la demande d'autorisation. */
export const START_TIMEOUT_MS = 30_000

export type AsrErrorCode =
  | 'unavailable'
  | 'not-allowed'
  | 'audio-capture'
  | 'no-speech'
  | 'network'
  | 'aborted'
  | 'timeout'
  | 'other'

export const ASR_MESSAGES: Record<AsrErrorCode, string> = {
  unavailable:
    "Ce navigateur ne sait pas écouter. Dis la phrase à voix haute, puis touche « Je l'ai dit ».",
  'not-allowed':
    "Le micro est refusé. Tu peux l'autoriser dans les réglages du navigateur, ou toucher « Je l'ai dit ».",
  'audio-capture': "Aucun micro n'est disponible. Vérifie qu'il est branché et libre.",
  'no-speech': "Je n'ai rien entendu. Rapproche-toi du micro et réessaie.",
  network: 'La reconnaissance vocale demande une connexion. Vérifie ton réseau et réessaie.',
  aborted: "L'écoute a été interrompue.",
  timeout: "L'écoute a duré trop longtemps. Réessaie.",
  other: 'La reconnaissance vocale a échoué. Réessaie.',
}

export class AsrError extends Error {
  constructor(readonly code: AsrErrorCode) {
    super(ASR_MESSAGES[code])
    this.name = 'AsrError'
  }
}

// Le DOM de TypeScript décrit les événements mais pas `SpeechRecognition` elle-même.
interface RecognitionResultList {
  readonly length: number
  readonly [index: number]: {
    readonly isFinal: boolean
    readonly length: number
    readonly [index: number]: { readonly transcript: string }
  }
}

interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  onresult: ((event: { resultIndex: number; results: RecognitionResultList }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: ((event: Event) => void) | null
  onspeechend: ((event: Event) => void) | null
  onaudiostart: ((event: Event) => void) | null
  start(): void
  stop(): void
  abort(): void
}

type RecognitionConstructor = new () => Recognition

function recognitionConstructor(): RecognitionConstructor | null {
  const g = globalThis as unknown as {
    SpeechRecognition?: RecognitionConstructor
    webkitSpeechRecognition?: RecognitionConstructor
  }
  return g.SpeechRecognition ?? g.webkitSpeechRecognition ?? null
}

export function isAsrAvailable(): boolean {
  return recognitionConstructor() !== null
}

/** Relève ce que le navigateur sait faire et le publie dans l'état des services voix. */
export function detectVoiceSupport(): void {
  setAvailability(isAsrAvailable(), isTtsAvailable())
}

function toCode(error: string): AsrErrorCode {
  switch (error) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'not-allowed'
    case 'audio-capture':
    case 'no-speech':
    case 'network':
    case 'aborted':
      return error
    default:
      return 'other'
  }
}

export interface ListenOptions {
  /** Reçoit le texte provisoire pendant que l'apprenant parle. */
  onInterim?: (text: string) => void
  /** L'apprenant s'est tu : l'écoute s'arrête et le navigateur analyse (état « analyse »). */
  onSpeechEnd?: () => void
  timeoutMs?: number
}

// Une seule écoute à la fois : la suivante interrompt la précédente.
let active: Recognition | null = null
// Interrompt l'écoute en cours et conclut sa promesse sans attendre `end`.
let cancelActive: (() => void) | null = null

/** Interrompt l'écoute en cours ; sa promesse est rejetée avec le code `aborted`. */
export function stopListening(): void {
  if (cancelActive) cancelActive()
  else active?.abort()
}

/**
 * Écoute une phrase et renvoie ses alternatives, la plus probable d'abord.
 * L'écoute s'arrête au premier silence, ou `timeoutMs` après que le micro a commencé à capter
 * (la demande d'autorisation du premier usage ne compte pas, dans la limite de `START_TIMEOUT_MS`).
 * Sans résultat final (Safari iOS en oublie parfois), le dernier texte provisoire en tient lieu.
 * À appeler depuis un geste de l'utilisateur (contrainte des navigateurs mobiles).
 */
export function listen(options: ListenOptions = {}): Promise<string[]> {
  const Ctor = recognitionConstructor()
  if (!Ctor) return Promise.reject(new AsrError('unavailable'))
  active?.abort()

  const recognition = new Ctor()
  recognition.lang = ASR_LANG
  recognition.continuous = false
  recognition.interimResults = options.onInterim !== undefined
  recognition.maxAlternatives = MAX_ALTERNATIVES
  active = recognition

  return new Promise<string[]>((resolve, reject) => {
    let alternatives: string[] | null = null
    let lastInterim = ''
    let failure: AsrError | null = null
    let settled = false

    const settle = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (active === recognition) {
        active = null
        cancelActive = null
      }
      if (alternatives && alternatives.length > 0) resolve(alternatives)
      else if (lastInterim && (failure === null || failure.code === 'timeout')) {
        resolve([lastInterim])
      } else reject(failure ?? new AsrError('no-speech'))
    }

    const expire = () => {
      failure = new AsrError('timeout')
      recognition.abort()
      // Certains navigateurs n'émettent plus `end` après `abort` : on conclut sans attendre.
      settle()
    }
    let timer = setTimeout(expire, START_TIMEOUT_MS)
    // Arrêt voulu par l'apprenant : certains navigateurs n'émettent plus `end` après `abort`,
    // on conclut donc tout de suite, sans noter le texte provisoire ni compter d'échec.
    cancelActive = () => {
      failure = new AsrError('aborted')
      lastInterim = ''
      recognition.abort()
      settle()
    }
    recognition.onaudiostart = () => {
      clearTimeout(timer)
      timer = setTimeout(expire, options.timeoutMs ?? LISTEN_TIMEOUT_MS)
    }

    recognition.onresult = (event) => {
      let interim = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]!
        if (result.isFinal) {
          alternatives = []
          for (let a = 0; a < result.length; a++) alternatives.push(result[a]!.transcript.trim())
        } else {
          interim += result[0]?.transcript ?? ''
        }
      }
      if (interim.trim()) {
        lastInterim = interim.trim()
        options.onInterim?.(lastInterim)
      }
    }
    recognition.onerror = (event) => {
      // Le délai maximal a déjà posé sa raison ; l'`aborted` qui suit n'en est que l'écho.
      failure ??= new AsrError(toCode(event.error))
    }
    recognition.onspeechend = () => {
      options.onSpeechEnd?.()
      recognition.stop()
    }
    recognition.onend = settle

    try {
      recognition.start()
    } catch {
      // `start` lève si une écoute tourne déjà (InvalidStateError).
      failure = new AsrError('other')
      settle()
    }
  })
}

/**
 * Juge des alternatives reconnues. `key` identifie la phrase à dire : les échecs du repli
 * « Je l'ai dit » se comptent par clé, et une nouvelle clé repart de zéro.
 */
export interface Scorer<T extends { ok: boolean }> {
  key: string
  score(alternatives: string[]): T
  /** Message affiché après un score trop bas. */
  retryMessage?: string
}

export const RETRY_MESSAGE = 'Presque ! Réécoute la phrase et réessaie.'

/**
 * Écoute l'apprenant, juge ses alternatives avec `scorer` et met à jour l'état :
 * un résultat `ok` remet les échecs à zéro, un résultat raté ou une erreur en ajoute un,
 * un micro refusé ou absent, ou une erreur réseau, active le repli tout de suite.
 * Une écoute interrompue ne compte pas.
 * Rejette avec une `AsrError` quand rien n'a pu être jugé.
 * Sert à toute activité qui juge autrement qu'en comparant à une phrase (mots-clés, roue de choix).
 */
export async function listenAndScore<T extends { ok: boolean }>(
  scorer: Scorer<T>,
  options: ListenOptions = {},
): Promise<T> {
  let alternatives: string[]
  try {
    alternatives = await listen(options)
  } catch (error) {
    const asrError = error instanceof AsrError ? error : new AsrError('other')
    switch (asrError.code) {
      case 'not-allowed':
        recordPermissionDenied(asrError.message)
        break
      case 'audio-capture':
        recordMicUnavailable(asrError.message)
        break
      case 'network':
        recordNetworkError(asrError.message)
        break
      case 'unavailable':
        detectVoiceSupport()
        break
      case 'aborted':
        break
      default:
        recordFailure(scorer.key, asrError.message)
    }
    throw asrError
  }
  const result = scorer.score(alternatives)
  if (result.ok) recordSuccess(scorer.key)
  else recordFailure(scorer.key, scorer.retryMessage ?? RETRY_MESSAGE)
  return result
}

/** Écoute l'apprenant et compare ce qu'il a dit à `expected` (voir `listenAndScore`). */
export function listenAndMatch(
  expected: string,
  options: ListenOptions = {},
): Promise<MatchResult> {
  return listenAndScore(
    { key: expected, score: (alternatives) => matchUtterance(expected, alternatives) },
    options,
  )
}
