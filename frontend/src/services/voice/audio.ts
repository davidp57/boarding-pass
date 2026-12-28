// Fichiers audio générés à l'avance par Kokoro (voir docs/architecture.md, « Fichiers audio »).
// L'index relie chaque texte à son fichier, par accent ; un seul élément <audio> joue tout,
// fichiers du modèle comme enregistrements de l'apprenant.

import appAudio from 'virtual:audio-app'

import { speechKey } from '@/core/speech'

export { speechKey, themeSpeechKeys } from '@/core/speech'

/** Dossier servi des fichiers audio : générés à la construction de l'image, ou en local dans `frontend/public/audio/`. */
export const AUDIO_BASE = '/audio/'
/**
 * Attente maximale avant que la lecture démarre : un fichier qui ne vient pas (réseau coupé,
 * jamais écouté) bascule sur la synthèse du navigateur au lieu de laisser l'apprenant attendre.
 */
export const START_TIMEOUT_MS = 4000

export interface AudioIndex {
  /** Par accent (`en-US`, `en-GB`) : clé du texte → nom du fichier. */
  voices: Record<string, Record<string, string>>
}

export class AudioPlaybackError extends Error {
  constructor(readonly code: 'unavailable' | 'failed' | 'timeout') {
    super(`Lecture du fichier audio impossible (${code}).`)
    this.name = 'AudioPlaybackError'
  }
}

/** Index des textes de l'interface, puis de chaque thème chargé. */
let index: AudioIndex | null = appAudio
/** Index des textes du dictionnaire, chargé avec lui. */
let vocabularyIndex: AudioIndex | null = null

/** Pour les tests : remplace tout l'index, ou l'oublie. */
export function setAudioIndex(value: AudioIndex | null): void {
  index = value
}

/** L'app a été construite avec ses fichiers audio ; sinon, elle garde la synthèse du navigateur. */
export function hasAudioIndex(): boolean {
  return index !== null
}

/** Ajoute l'index d'un thème, chargé avec son contenu (`content/themes.ts`). */
export function addAudioIndex(part: AudioIndex | null): void {
  if (!part) return
  const voices = { ...index?.voices }
  for (const [accent, files] of Object.entries(part.voices))
    voices[accent] = { ...voices[accent], ...files }
  index = { voices }
}

/**
 * Charge l'index audio du dictionnaire, à la demande : il ne pèse pas sur l'ouverture de l'app.
 * Sans lui, les mots se lisent avec la synthèse du navigateur.
 */
export async function loadVocabularyAudioIndex(
  load: () => Promise<AudioIndex | null> = async () =>
    (await import('virtual:audio-vocabulary')).default,
): Promise<void> {
  if (vocabularyIndex) return
  try {
    vocabularyIndex = await load()
  } catch (error) {
    console.warn('Index audio du dictionnaire non chargé', error)
  }
}

/** Pour les tests : pose ou oublie l'index audio du dictionnaire. */
export function setVocabularyAudioIndex(value: AudioIndex | null): void {
  vocabularyIndex = value
}

/** Adresse du fichier de `text` pour `accent`, ou null s'il n'y en a pas. */
export function audioUrl(text: string, accent: string): string | null {
  const key = speechKey(text)
  const file = index?.voices[accent]?.[key] ?? vocabularyIndex?.voices[accent]?.[key]
  return file ? `${AUDIO_BASE}${file}` : null
}

// ── Lecture ──────────────────────────────────────────────────────────────────

interface Playing {
  finish: (error?: Error) => void
}

let element: HTMLAudioElement | null = null
let playing: Playing | null = null

/** L'élément partagé : iOS le débloque au premier geste, puis le laisse jouer. */
function player(): HTMLAudioElement | null {
  if (element) return element
  if (typeof globalThis.Audio === 'undefined') return null
  element = new Audio()
  element.preload = 'auto'
  return element
}

/** Pour les tests : oublie l'élément partagé. */
export function resetAudioPlayer(): void {
  stopAudio()
  element = null
}

/** Arrête la lecture en cours ; sa promesse se résout. */
export function stopAudio(): void {
  playing?.finish()
  element?.pause()
}

/**
 * Joue `url` à la vitesse `rate`, hauteur de voix préservée.
 * `play()` est appelé tout de suite, sans attente : appelée depuis un geste, la lecture
 * respecte la contrainte d'iOS. La promesse se résout en fin de lecture ou à l'arrêt, y compris
 * une pause imposée par le système (appel, verrouillage sur iOS) : la scène qui attend continue.
 */
export function playAudio(url: string, rate = 1): Promise<void> {
  const audio = player()
  if (!audio) return Promise.reject(new AudioPlaybackError('unavailable'))
  stopAudio()
  // Changer de source remet la vitesse à `defaultPlaybackRate` : on règle les deux
  audio.defaultPlaybackRate = rate
  audio.playbackRate = rate
  audio.preservesPitch = true
  audio.src = url
  return new Promise<void>((resolve, reject) => {
    let started = false
    const timer = setTimeout(() => {
      if (!started) me.finish(new AudioPlaybackError('timeout'))
    }, START_TIMEOUT_MS)
    const cleanup = () => {
      clearTimeout(timer)
      audio.removeEventListener('playing', onPlaying)
      audio.removeEventListener('ended', onEnded)
      audio.removeEventListener('pause', onPause)
      audio.removeEventListener('error', onError)
    }
    const me: Playing = {
      finish(error) {
        if (playing !== me) return
        playing = null
        cleanup()
        if (error) {
          audio.pause()
          reject(error)
        } else resolve()
      },
    }
    const onPlaying = () => {
      started = true
    }
    const onEnded = () => me.finish()
    // Seulement après le départ : la pause de la lecture précédente arrive encore après coup
    const onPause = () => {
      if (started) me.finish()
    }
    const onError = () => me.finish(new AudioPlaybackError('failed'))
    playing = me
    audio.addEventListener('playing', onPlaying)
    audio.addEventListener('ended', onEnded)
    audio.addEventListener('pause', onPause)
    audio.addEventListener('error', onError)
    audio.play().catch((error: unknown) => {
      // Une lecture remplacée par une autre rejette `play()` : ce n'est pas un échec
      if (playing === me)
        me.finish(error instanceof Error ? error : new AudioPlaybackError('failed'))
    })
  })
}

/**
 * Le navigateur lit un fichier audio par requêtes partielles (`Range`), que le service worker
 * ne met pas en cache. Une requête entière, après coup, l'y range pour le hors-ligne.
 */
export function warmAudioCache(url: string): void {
  if (typeof globalThis.fetch !== 'function') return
  void globalThis.fetch(url).catch(() => undefined)
}
