// Lecture à voix haute (voir docs/architecture.md, « Fichiers audio » et « Limites connues des
// navigateurs »). Lit une phrase anglaise avec l'accent choisi dans les réglages du profil :
// le fichier généré par Kokoro s'il existe, sinon la synthèse du navigateur.

import { audioUrl, playAudio, stopAudio, warmAudioCache } from './audio'

export type VoiceAccent = 'en-US' | 'en-GB'
export type SpeechSpeed = 'normal' | 'slow'

export const SLOW_RATE = 0.7
/** Attente maximale de l'événement `voiceschanged` quand le navigateur charge ses voix. */
export const VOICES_TIMEOUT_MS = 1500

/**
 * Durée au-delà de laquelle une lecture est tenue pour finie. Chrome perd parfois un énoncé
 * sans émettre ni `end` ni `error` (onglet en arrière-plan sur Android) : sans ce garde-fou,
 * la promesse ne se résoudrait jamais.
 */
export function speechGuardMs(text: string, rate: number): number {
  return 5000 + (text.length * 150) / rate
}

export interface SpeakOptions {
  accent: VoiceAccent
  speed?: SpeechSpeed
}

export class TtsError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message)
    this.name = 'TtsError'
  }
}

function synth(): SpeechSynthesis | null {
  return typeof globalThis.speechSynthesis === 'undefined' ? null : globalThis.speechSynthesis
}

export function isTtsAvailable(): boolean {
  return synth() !== null && typeof globalThis.SpeechSynthesisUtterance !== 'undefined'
}

/** Code de langue unifié : Android annonce parfois `en_US`. */
function langOf(voice: SpeechSynthesisVoice): string {
  return voice.lang.replace('_', '-').toLowerCase()
}

/**
 * Choisit la voix de l'accent demandé ; à défaut, n'importe quelle voix anglaise.
 * À qualité égale, la voix par défaut du système passe devant.
 */
export function pickVoice(
  voices: readonly SpeechSynthesisVoice[],
  accent: VoiceAccent,
): SpeechSynthesisVoice | null {
  const byDefault = (list: SpeechSynthesisVoice[]) => list.find((v) => v.default) ?? list[0] ?? null
  const exact = voices.filter((v) => langOf(v) === accent.toLowerCase())
  if (exact.length > 0) return byDefault(exact)
  const english = voices.filter((v) => langOf(v) === 'en' || langOf(v).startsWith('en-'))
  return byDefault(english)
}

/**
 * Renvoie les voix du navigateur. Chrome les charge après coup : si la liste est vide,
 * on attend `voiceschanged`, au plus `timeoutMs`, puis on rend ce qu'il y a.
 */
export function loadVoices(timeoutMs = VOICES_TIMEOUT_MS): Promise<SpeechSynthesisVoice[]> {
  const s = synth()
  if (!s) return Promise.resolve([])
  const now = s.getVoices()
  if (now.length > 0) return Promise.resolve(now)
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer)
      s.removeEventListener('voiceschanged', done)
      resolve(s.getVoices())
    }
    const timer = setTimeout(done, timeoutMs)
    s.addEventListener('voiceschanged', done)
  })
}

// Chrome peut ramasser l'énoncé en cours et ne jamais émettre `end` : on garde une référence.
let current: SpeechSynthesisUtterance | null = null
// Numéro de la dernière lecture demandée : seule elle a le droit de parler.
let requests = 0

/** Arrête la lecture en cours ; sa promesse se résout. */
export function stopSpeaking(): void {
  requests++
  stopAudio()
  synth()?.cancel()
}

/** Vitesse de lecture, pour le fichier comme pour la synthèse. */
export function speechRate(speed: SpeechSpeed | undefined): number {
  return speed === 'slow' ? SLOW_RATE : 1
}

/**
 * Lit `text`. La promesse se résout en fin de lecture, ou quand une autre lecture
 * (ou `stopSpeaking`) l'interrompt ; elle est rejetée sur une vraie erreur.
 * À appeler depuis un geste de l'utilisateur (contrainte des navigateurs mobiles) : le fichier
 * audio démarre avant toute attente, la synthèse de secours vient après un échec du fichier.
 */
export async function speak(text: string, options: SpeakOptions): Promise<void> {
  const url = audioUrl(text, options.accent)
  if (url) {
    const turn = ++requests
    synth()?.cancel()
    try {
      // Aucun `await` avant cet appel : `play()` part dans le geste de l'apprenant
      await playAudio(url, speechRate(options.speed))
      warmAudioCache(url)
      return
    } catch {
      // Fichier absent ou illisible (hors ligne, jamais écouté) : la synthèse prend le relais
      if (turn !== requests) return
    }
  }
  return speakWithSynthesis(text, options)
}

/** Lit `text` avec la synthèse du navigateur. */
export async function speakWithSynthesis(text: string, options: SpeakOptions): Promise<void> {
  const s = synth()
  if (!s || !isTtsAvailable()) {
    throw new TtsError(
      "La lecture à voix haute n'est pas disponible sur ce navigateur.",
      'unavailable',
    )
  }
  const turn = ++requests
  s.cancel()
  const voices = await loadVoices()
  // Une lecture demandée pendant le chargement des voix passe devant celle-ci.
  if (turn !== requests) return
  s.cancel()
  const voice = pickVoice(voices, options.accent)
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = voice?.lang ?? options.accent
  if (voice) utterance.voice = voice
  utterance.rate = speechRate(options.speed)
  current = utterance
  let guard: ReturnType<typeof setTimeout> | undefined
  await new Promise<void>((resolve, reject) => {
    guard = setTimeout(resolve, speechGuardMs(text, utterance.rate))
    utterance.onend = () => resolve()
    utterance.onerror = (event) => {
      // Une lecture coupée par une autre, ou par stopSpeaking, n'est pas une erreur.
      if (event.error === 'interrupted' || event.error === 'canceled') resolve()
      else reject(new TtsError('La lecture à voix haute a échoué. Réessaie.', event.error))
    }
    s.speak(utterance)
  }).finally(() => {
    clearTimeout(guard)
    if (current === utterance) current = null
  })
}
