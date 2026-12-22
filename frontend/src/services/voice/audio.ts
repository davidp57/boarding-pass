// Fichiers audio générés à l'avance par Kokoro (voir docs/architecture.md, « Fichiers audio »).
// L'index relie chaque texte à son fichier, par accent ; un seul élément <audio> joue tout,
// fichiers du modèle comme enregistrements de l'apprenant.

/** Dossier servi des fichiers audio : générés à la construction de l'image, ou en local dans `frontend/public/audio/`. */
export const AUDIO_BASE = '/audio/'
/**
 * Attente maximale avant que la lecture démarre : un fichier qui ne vient pas (réseau coupé,
 * jamais écouté) bascule sur la synthèse du navigateur au lieu de laisser l'apprenant attendre.
 */
export const START_TIMEOUT_MS = 4000

export interface AudioIndex {
  version: number
  generator: string
  /** Par accent (`en-US`, `en-GB`) : clé du texte → nom du fichier. */
  voices: Record<string, Record<string, string>>
}

export class AudioPlaybackError extends Error {
  constructor(readonly code: 'unavailable' | 'failed' | 'timeout') {
    super(`Lecture du fichier audio impossible (${code}).`)
    this.name = 'AudioPlaybackError'
  }
}

let index: AudioIndex | null = null
/** Index des textes propres au dictionnaire, chargé avec lui. */
let vocabularyIndex: AudioIndex | null = null

/** Clé d'un texte : trous `[mot]` ouverts, espaces resserrés (même règle que le générateur). */
export function speechKey(text: string): string {
  return text
    .replace(/\[([^\]]+)\]/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

export function setAudioIndex(value: AudioIndex | null): void {
  index = value
}

export function hasAudioIndex(): boolean {
  return index !== null
}

/**
 * Charge l'index embarqué dans le bundle (un morceau à part, précaché par le service worker).
 * Rend vrai s'il est là ; sans index, l'app garde la synthèse du navigateur.
 */
export async function loadAudioIndex(
  load: (() => Promise<AudioIndex>) | undefined = bundledIndex,
): Promise<boolean> {
  try {
    index = load ? await load() : null
  } catch {
    index = null
  }
  return index !== null
}

// `import.meta.glob` plutôt qu'un `import()` : sans fichier d'index, l'app se construit quand même
const bundled = import.meta.glob<AudioIndex>('@content/audio-index.json', { import: 'default' })
const bundledIndex = Object.values(bundled)[0]

const bundledVocabulary = import.meta.glob<AudioIndex>('@content/audio-index-vocabulary.json', {
  import: 'default',
})

/**
 * Charge l'index audio du dictionnaire, à la demande : il ne pèse pas sur l'ouverture de l'app.
 * Sans lui, les mots se lisent avec la synthèse du navigateur.
 */
export async function loadVocabularyAudioIndex(
  load: (() => Promise<AudioIndex>) | undefined = Object.values(bundledVocabulary)[0],
): Promise<void> {
  if (vocabularyIndex) return
  try {
    vocabularyIndex = load ? await load() : null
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
  // Un texte commun à un thème et au dictionnaire n'est que dans l'index des thèmes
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

// ── Textes d'un thème ────────────────────────────────────────────────────────

const TEXT_KEYS = new Set(['en', 'long'])
const TEXT_LIST_KEYS = new Set(['hints'])

/**
 * Les textes anglais lus à voix haute d'un thème, dans leur ordre d'apparition et sans doublon :
 * mêmes champs que le générateur (`backend/content/speech.py`).
 */
export function themeSpeechKeys(theme: unknown): string[] {
  const keys = new Set<string>()
  const add = (text: string) => {
    const key = speechKey(text)
    if (key) keys.add(key)
  }
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const item of node) walk(item)
    } else if (node && typeof node === 'object') {
      for (const [key, value] of Object.entries(node)) {
        if (TEXT_KEYS.has(key) && typeof value === 'string') add(value)
        else if (TEXT_LIST_KEYS.has(key) && Array.isArray(value)) {
          for (const item of value) if (typeof item === 'string') add(item)
        } else walk(value)
      }
    }
  }
  walk(theme)
  return [...keys]
}
