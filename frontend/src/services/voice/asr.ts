// Reconnaissance vocale (voir docs/architecture.md, « Vérification vocale », « Limites connues des
// navigateurs » et « Reconnaissance sur le serveur »). Écoute une phrase et la compare à la phrase
// attendue, par la reconnaissance du navigateur ou par le serveur (`strategy.ts`).

import { isMicFailure, matchUtterance, type MatchResult } from '@/core/match'

import { browserOffline } from './network'
import {
  cancelServerListening,
  finishServerListening,
  isServerListening,
  listenOnServer,
} from './server-asr'
import {
  recordFailure,
  recordHeard,
  recordMicUnavailable,
  recordNetworkError,
  recordPermissionDenied,
  recordSuccess,
  setAvailability,
  setOffline,
} from './state'
import { activeStrategy } from './strategy'
import { isTtsAvailable, stopSpeaking } from './tts'

export const ASR_LANG = 'en-US'
export const MAX_ALTERNATIVES = 5
/** Durée maximale d'une écoute, silence compris, comptée dès que le micro capte. */
export const LISTEN_TIMEOUT_MS = 10_000
/** Attente maximale avant que le micro capte : laisse le temps de répondre à la demande d'autorisation. */
export const START_TIMEOUT_MS = 30_000
/**
 * Attente maximale de la fin (`end`) d'une écoute précédente encore ouverte avant d'en démarrer
 * une autre : au-delà, on démarre quand même.
 */
export const END_WAIT_MS = 1000
/**
 * Après la fin de la parole, délai laissé au navigateur pour conclure seul avant de lui
 * demander `stop()`. Couper une écoute peut rendre sourde la suivante sur iOS (bug WebKit 321436).
 */
export const SPEECH_END_GRACE_MS = 1500

export type AsrErrorCode =
  | 'unavailable'
  | 'not-allowed'
  | 'audio-capture'
  | 'no-speech'
  | 'network'
  | 'aborted'
  | 'timeout'
  | 'server'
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
  server: "Le serveur n'a pas pu analyser ta voix. Dis la phrase, puis touche « Je l'ai dit ».",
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
  onstart?: ((event: Event) => void) | null
  onsoundstart?: ((event: Event) => void) | null
  onspeechstart?: ((event: Event) => void) | null
  onsoundend?: ((event: Event) => void) | null
  onaudioend?: ((event: Event) => void) | null
  onnomatch?: ((event: Event) => void) | null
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

/** Une reconnaissance est possible ici : celle du navigateur, ou le serveur. */
export function isAsrAvailable(): boolean {
  return activeStrategy() !== 'none'
}

/** L'écoute passe par le serveur : elle enregistre elle-même, pour « Moi ». */
export function usesServerRecognition(): boolean {
  return activeStrategy() === 'server'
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
  /**
   * La capture est finie (silence repéré par le navigateur, micro relâché ou butoir) : la phrase
   * s'analyse (état « analyse »).
   */
  onSpeechEnd?: () => void
  timeoutMs?: number
  /** Délai avant `stop()` après la fin de la parole (`SPEECH_END_GRACE_MS`) ; 0 coupe tout de suite. */
  speechEndGraceMs?: number
  /** Reçoit chaque événement de l'écoute (page de diagnostic du micro, début de la capture). */
  onEvent?: (event: AsrEvent) => void
  /** Impose la reconnaissance (page de diagnostic) ; par défaut, celle du réglage. */
  strategy?: 'browser' | 'server'
  /**
   * Par le serveur : reçoit le niveau sonore du micro, de 0 à 1, pendant la capture (jauge du
   * bouton). La reconnaissance du navigateur ne donne pas son flux : rien n'est envoyé.
   */
  onLevel?: (level: number) => void
}

export type AsrEventName =
  | 'start'
  | 'audiostart'
  | 'soundstart'
  | 'speechstart'
  | 'speechend'
  | 'soundend'
  | 'audioend'
  | 'result'
  | 'nomatch'
  | 'error'
  | 'end'
  | 'upload'

export interface AsrEvent {
  name: AsrEventName
  /** Texte reconnu (`result`) ou code d'erreur (`error`). */
  detail?: string
  /** Écoute par le serveur : durée de l'aller-retour de l'envoi (`result`, `error`), en ms. */
  ms?: number
}

// Une seule écoute à la fois : la suivante interrompt la précédente.
let active: Recognition | null = null
// Interrompt l'écoute en cours et conclut sa promesse sans attendre `end`.
let cancelActive: (() => void) | null = null
// Demande au navigateur de conclure l'écoute en cours avec ce qu'il a entendu (micro relâché).
let finishActive: (() => void) | null = null
// Écoute démarrée dont le navigateur n'a pas encore émis `end` : tant qu'elle tient le micro,
// iOS laisse sourde une nouvelle écoute. Elle survit à sa promesse quand on conclut sans `end`.
let open: { recognition: Recognition; ended: Promise<void> } | null = null
// Numéro de la dernière demande d'écoute : une demande plus récente, ou un arrêt, annule
// celle qui attend la fin de la précédente.
let requests = 0

/** Une écoute démarrée n'a pas encore rendu le micro (événement `end`). */
export function isListeningOpen(): boolean {
  return open !== null
}

/** Pour les tests : oublie l'écoute en cours et celle qui n'a pas rendu le micro. */
export function resetListening(): void {
  requests++
  cancelServerListening()
  active = null
  cancelActive = null
  finishActive = null
  open = null
}

/** Interrompt l'écoute en cours ; sa promesse est rejetée avec le code `aborted`. */
export function stopListening(): void {
  requests++
  cancelServerListening()
  if (cancelActive) cancelActive()
  else active?.abort()
}

/**
 * Micro relâché, ou second appui : l'apprenant a fini sa phrase. Par le serveur, la capture
 * s'arrête et ce qui a été dit part être transcrit ; avec le navigateur, `stop()` lui demande de
 * conclure avec ce qu'il a entendu. Avant que le micro capte, il n'y a rien à conclure : l'écoute
 * s'interrompt (`stopListening`), sans compter d'échec.
 */
export function finishListening(): void {
  if (isServerListening()) finishServerListening()
  else if (finishActive) finishActive()
  else stopListening()
}

/**
 * Écoute une phrase et renvoie ses alternatives, la plus probable d'abord.
 * L'écoute s'arrête au premier silence, au relâcher du micro (`finishListening`), ou `timeoutMs`
 * après que le micro a commencé à capter
 * (la demande d'autorisation du premier usage ne compte pas, dans la limite de `START_TIMEOUT_MS`).
 * Sans résultat final (Safari iOS en oublie parfois), le dernier texte provisoire en tient lieu.
 * À appeler depuis un geste de l'utilisateur (contrainte des navigateurs mobiles).
 *
 * La lecture audio en cours s'arrête avant d'ouvrir le micro. Une écoute précédente qui n'a pas
 * encore rendu le micro (`end`) est interrompue et attendue, au plus `END_WAIT_MS` : démarrer
 * avant laisse la nouvelle sourde sur iOS. Dans le cas courant, la précédente est déjà finie et
 * l'écoute démarre tout de suite, dans le geste de l'apprenant.
 *
 * Quand la reconnaissance passe par le serveur (réglage, ou `options.strategy`), l'écoute est
 * celle de `listenOnServer` : enregistrement jusqu'au relâcher du micro, puis envoi.
 */
export function listen(options: ListenOptions = {}): Promise<string[]> {
  const strategy = options.strategy ?? activeStrategy()
  if (strategy === 'server') {
    requests++
    stopSpeaking()
    if (cancelActive) cancelActive()
    else open?.recognition.abort()
    return listenOnServer(options)
  }
  const Ctor = recognitionConstructor()
  if (!Ctor) return Promise.reject(new AsrError('unavailable'))
  const request = ++requests
  cancelServerListening()
  stopSpeaking()
  if (cancelActive) cancelActive()
  else open?.recognition.abort()
  // Un navigateur qui émet `end` aussitôt après `abort` a déjà rendu le micro : on reste dans le geste
  const previous = open
  if (!previous) return startListening(Ctor, options)
  return waitFor(previous.ended, END_WAIT_MS).then(() => {
    if (request !== requests) throw new AsrError('aborted')
    return startListening(Ctor, options)
  })
}

function waitFor(promise: Promise<void>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms)
    void promise.then(() => {
      clearTimeout(timer)
      resolve()
    })
  })
}

function startListening(Ctor: RecognitionConstructor, options: ListenOptions): Promise<string[]> {
  const recognition = new Ctor()
  recognition.lang = ASR_LANG
  recognition.continuous = false
  recognition.interimResults = options.onInterim !== undefined
  recognition.maxAlternatives = MAX_ALTERNATIVES
  active = recognition
  const emit = (name: AsrEventName, detail?: string) => options.onEvent?.({ name, detail })
  let markEnded = () => {}
  const session = {
    recognition,
    ended: new Promise<void>((resolve) => (markEnded = resolve)),
  }

  return new Promise<string[]>((resolve, reject) => {
    let alternatives: string[] | null = null
    let lastInterim = ''
    let failure: AsrError | null = null
    let settled = false
    let graceTimer: ReturnType<typeof setTimeout> | undefined

    const settle = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      clearTimeout(graceTimer)
      if (active === recognition) {
        active = null
        cancelActive = null
        finishActive = null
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
    recognition.onstart = () => emit('start')
    recognition.onsoundstart = () => emit('soundstart')
    recognition.onspeechstart = () => emit('speechstart')
    recognition.onsoundend = () => emit('soundend')
    recognition.onaudioend = () => emit('audioend')
    recognition.onnomatch = () => emit('nomatch')
    recognition.onaudiostart = () => {
      emit('audiostart')
      // Le micro capte : un relâcher conclut avec ce qui a été entendu, au lieu d'interrompre
      if (active === recognition) finishActive = () => recognition.stop()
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
      emit('result', alternatives?.[0] ?? interim.trim())
    }
    recognition.onerror = (event) => {
      emit('error', event.error)
      // Le délai maximal a déjà posé sa raison ; l'`aborted` qui suit n'en est que l'écho.
      failure ??= new AsrError(toCode(event.error))
    }
    recognition.onspeechend = () => {
      emit('speechend')
      options.onSpeechEnd?.()
      // Sans `continuous`, le navigateur conclut seul ; `stop()` ne sert qu'à celui qui traîne
      const grace = options.speechEndGraceMs ?? SPEECH_END_GRACE_MS
      if (grace <= 0) recognition.stop()
      else graceTimer = setTimeout(() => recognition.stop(), grace)
    }
    recognition.onend = () => {
      emit('end')
      if (open === session) open = null
      markEnded()
      settle()
    }

    try {
      recognition.start()
      open = session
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
export interface Scorer<T extends { ok: boolean; alone?: string }> {
  key: string
  score(alternatives: string[]): T
  /** Message affiché après un score trop bas. */
  retryMessage?: string
}

export const RETRY_MESSAGE = 'Presque ! Réécoute la phrase et réessaie.'

/**
 * Écoute l'apprenant, juge ses alternatives avec `scorer` et met à jour l'état :
 * un résultat `ok` remet les échecs à zéro, un résultat raté ou une erreur en ajoute un,
 * un micro refusé ou absent, une reconnaissance en panne ou un réseau absent active le repli tout
 * de suite.
 * Une écoute interrompue ne compte pas, ni le mot appris dit sans sa phrase (`isMicFailure`).
 * Rejette avec une `AsrError` quand rien n'a pu être jugé.
 * Sert à toute activité qui juge autrement qu'en comparant à une phrase (mots-clés, roue de choix).
 */
export async function listenAndScore<T extends { ok: boolean; alone?: string }>(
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
        // Celui du navigateur peut manquer seul : le nôtre répond peut-être
        if (browserOffline() || (options.strategy ?? activeStrategy()) === 'server') {
          setOffline(true)
          break
        }
        recordNetworkError(asrError.message)
        break
      case 'server':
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
  recordHeard()
  const result = scorer.score(alternatives)
  if (result.ok) recordSuccess(scorer.key)
  else if (isMicFailure(result)) recordFailure(scorer.key, scorer.retryMessage ?? RETRY_MESSAGE)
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
