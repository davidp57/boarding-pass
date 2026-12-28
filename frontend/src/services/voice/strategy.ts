// Choix de la reconnaissance vocale (voir docs/architecture.md, « Reconnaissance sur le serveur ») :
// celle du navigateur, ou le serveur (Whisper) à qui l'app envoie l'enregistrement.
// Le réglage vit sur l'appareil (localStorage) et non dans le profil : le bon choix dépend du
// navigateur, et un même compte peut servir sur un iPhone et sur un ordinateur.

import { isRecordingAvailable } from './recorder'

/** Réglage de l'apprenant. */
export type AsrMode = 'auto' | 'browser' | 'server'
/** Reconnaissance réellement utilisée ; `none` : aucune n'est possible sur ce navigateur. */
export type AsrStrategy = 'browser' | 'server' | 'none'

export const ASR_MODE_KEY = 'bp.asrMode'
const MODES: readonly AsrMode[] = ['auto', 'browser', 'server']

export interface AsrEnvironment {
  userAgent: string
  /** Le navigateur fournit `SpeechRecognition` (ou `webkitSpeechRecognition`). */
  browserRecognition: boolean
  /** Le navigateur sait enregistrer (`MediaRecorder` et `getUserMedia`). */
  recording: boolean
}

/**
 * Moteur WebKit : Safari, et tous les navigateurs d'iOS et d'iPadOS (Chrome y compris, qui
 * s'y annonce `CriOS`). Leur reconnaissance n'écoute qu'une fois par page (bug WebKit 321436).
 * Chrome, Edge, Samsung Internet et les WebView d'Android s'annoncent avec `Chrome/`.
 */
export function isWebKitEngine(userAgent: string): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true
  return /AppleWebKit\//.test(userAgent) && !/(Chrome|Chromium)\//.test(userAgent)
}

/**
 * La reconnaissance à utiliser. En automatique : le serveur sur WebKit et là où le navigateur
 * n'a pas de reconnaissance, le navigateur ailleurs. Un choix imposé qui n'est pas possible
 * sur ce navigateur cède la place à l'autre.
 */
export function resolveStrategy(mode: AsrMode, env: AsrEnvironment): AsrStrategy {
  const serverFirst =
    mode === 'server' ||
    (mode === 'auto' && (isWebKitEngine(env.userAgent) || !env.browserRecognition))
  const order: AsrStrategy[] = serverFirst ? ['server', 'browser'] : ['browser', 'server']
  for (const strategy of order) {
    if (strategy === 'server' && env.recording) return 'server'
    if (strategy === 'browser' && env.browserRecognition) return 'browser'
  }
  return 'none'
}

export function getAsrMode(): AsrMode {
  try {
    const stored = localStorage.getItem(ASR_MODE_KEY)
    return MODES.includes(stored as AsrMode) ? (stored as AsrMode) : 'auto'
  } catch {
    // localStorage indisponible (navigation privée) : réglage par défaut
    return 'auto'
  }
}

export function setAsrMode(mode: AsrMode): void {
  try {
    if (mode === 'auto') localStorage.removeItem(ASR_MODE_KEY)
    else localStorage.setItem(ASR_MODE_KEY, mode)
  } catch {
    // Sans localStorage, le réglage ne survit pas au rechargement
  }
}

export function hasBrowserRecognition(): boolean {
  const g = globalThis as unknown as {
    SpeechRecognition?: unknown
    webkitSpeechRecognition?: unknown
  }
  return Boolean(g.SpeechRecognition ?? g.webkitSpeechRecognition)
}

/** L'environnement de ce navigateur. */
export function currentEnvironment(): AsrEnvironment {
  return {
    userAgent: typeof navigator === 'undefined' ? '' : (navigator.userAgent ?? ''),
    browserRecognition: hasBrowserRecognition(),
    recording: isRecordingAvailable(),
  }
}

/** La reconnaissance à utiliser ici, d'après le réglage de l'appareil. */
export function activeStrategy(mode: AsrMode = getAsrMode()): AsrStrategy {
  return resolveStrategy(mode, currentEnvironment())
}
