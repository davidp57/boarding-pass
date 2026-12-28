// État des services voix, sans Vue : les composants s'y abonnent pour savoir quand
// proposer le repli « Je l'ai dit » (voir docs/architecture.md, « Vérification vocale »).

/** Nombre d'échecs d'affilée, sur une même phrase, après lequel le repli s'affiche. */
export const MAX_FAILURES = 2

export interface VoiceState {
  /** Une reconnaissance est possible : celle du navigateur, ou le serveur (`strategy.ts`). */
  asrAvailable: boolean
  /** Le navigateur fournit `speechSynthesis`. */
  ttsAvailable: boolean
  /** L'index des fichiers audio générés est chargé : la lecture ne dépend plus du navigateur. */
  audioFiles: boolean
  /** Micro refusé par l'apprenant ou par le navigateur ; reste vrai jusqu'au rechargement. */
  permissionDenied: boolean
  /** Aucun micro utilisable (absent ou occupé). */
  micUnavailable: boolean
  /**
   * Pas de réseau, ou notre serveur injoignable : le micro ne fait plus qu'enregistrer, et « Je
   * l'ai dit » valide. `network.ts` le retire dès que le serveur répond.
   */
  offline: boolean
  /**
   * En ligne, mais la reconnaissance n'a pas répondu : notre serveur en erreur, ou celui du
   * navigateur injoignable. « Je l'ai dit » apparaît ; le micro reste, pour réessayer.
   */
  networkError: boolean
  /**
   * Enregistrer la voix a privé la reconnaissance du micro (constaté sur certains navigateurs
   * mobiles) : le micro ne fait plus qu'enregistrer, et « Je l'ai dit » valide.
   */
  recordingConflict: boolean
  /** Échecs d'affilée sur la phrase en cours (score trop bas, silence, délai). */
  consecutiveFailures: number
  /** Dernier message d'erreur, en français, à afficher sous le bouton micro. */
  lastError: string | null
}

type Listener = (state: Readonly<VoiceState>) => void

let state: VoiceState = initialState()
// Phrase sur laquelle portent les échecs comptés.
let failuresFor: string | null = null
const listeners = new Set<Listener>()

function initialState(): VoiceState {
  return {
    asrAvailable: false,
    ttsAvailable: false,
    audioFiles: false,
    permissionDenied: false,
    micUnavailable: false,
    offline: false,
    networkError: false,
    recordingConflict: false,
    consecutiveFailures: 0,
    lastError: null,
  }
}

function set(patch: Partial<VoiceState>): void {
  state = { ...state, ...patch }
  for (const listener of listeners) listener(state)
}

export function getVoiceState(): Readonly<VoiceState> {
  return state
}

/** Appelle `listener` à chaque changement ; renvoie de quoi se désabonner. */
export function subscribeVoiceState(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * Le bouton « Je l'ai dit » s'affiche : API absente, micro refusé ou absent, réseau absent,
 * reconnaissance en panne, enregistrement qui gêne la reconnaissance, ou deux échecs.
 */
export function needsSelfAssessment(s: Readonly<VoiceState> = state): boolean {
  return (
    !s.asrAvailable ||
    s.permissionDenied ||
    s.micUnavailable ||
    s.offline ||
    s.networkError ||
    s.recordingConflict ||
    s.consecutiveFailures >= MAX_FAILURES
  )
}

export function setAvailability(asr: boolean, tts: boolean): void {
  if (state.asrAvailable !== asr || state.ttsAvailable !== tts) {
    set({ asrAvailable: asr, ttsAvailable: tts })
  }
}

export function setAudioFiles(available: boolean): void {
  if (state.audioFiles !== available) set({ audioFiles: available })
}

/** Lecture à voix haute possible : fichiers audio ou synthèse du navigateur. */
export function canSpeak(s: Readonly<VoiceState> = state): boolean {
  return s.audioFiles || s.ttsAvailable
}

/** Les échecs se comptent par phrase : une nouvelle phrase repart de zéro. */
function focus(expected: string): void {
  if (failuresFor !== expected) {
    failuresFor = expected
    if (state.consecutiveFailures !== 0) set({ consecutiveFailures: 0 })
  }
}

export function recordSuccess(expected: string): void {
  failuresFor = expected
  recordHeard()
  set({ consecutiveFailures: 0, lastError: null })
}

/** La voix a été entendue et jugée : le micro et la reconnaissance marchent de nouveau. */
export function recordHeard(): void {
  if (state.micUnavailable || state.networkError || state.offline)
    set({ micUnavailable: false, networkError: false, offline: false })
}

export function setOffline(offline: boolean): void {
  if (state.offline !== offline) set({ offline })
}

export function recordFailure(expected: string, message: string): void {
  focus(expected)
  set({ consecutiveFailures: state.consecutiveFailures + 1, lastError: message })
}

export function recordPermissionDenied(message: string): void {
  set({ permissionDenied: true, lastError: message })
}

export function recordMicUnavailable(message: string): void {
  set({ micUnavailable: true, lastError: message })
}

export function recordRecordingConflict(): void {
  if (!state.recordingConflict) set({ recordingConflict: true })
}

export function recordNetworkError(message: string): void {
  set({ networkError: true, lastError: message })
}

/** Remet le compteur à zéro, par exemple quand l'activité change. */
export function resetFailures(): void {
  failuresFor = null
  set({ consecutiveFailures: 0, lastError: null })
}

/** Pour les tests : état de départ, sans abonnés. */
export function resetVoiceState(): void {
  state = initialState()
  failuresFor = null
  listeners.clear()
}
