// Audio d'un thème téléchargé d'avance (voir docs/architecture.md, « Hors ligne »). Les fichiers vont
// dans le cache que le service worker lit déjà (`vite.config.ts`, cache `audio`) : une fois rangés,
// ils se jouent sans réseau, sans rien changer à la lecture.

import { audioUrl, themeSpeechKeys } from './audio'

/** Nom du cache du service worker ; le même que `cacheName` dans `vite.config.ts`. */
export const AUDIO_CACHE = 'audio'
/** Téléchargements menés de front : assez pour aller vite, sans gêner une lecture en cours. */
const PARALLEL = 6

/** Ce navigateur sait garder des fichiers. */
export function canStoreAudio(): boolean {
  return typeof globalThis.caches !== 'undefined'
}

/** Adresses des fichiers audio de `theme` (un thème à un niveau) pour `accent`, sans doublon. */
export function themeAudioUrls(theme: unknown, accent: string): string[] {
  const urls = themeSpeechKeys(theme).flatMap((key) => audioUrl(key, accent) ?? [])
  return [...new Set(urls)]
}

/**
 * Un vrai fichier audio : pour un fichier absent, le serveur répond 200 avec la page de l'app, qu'il
 * ne faut ni garder ni compter.
 */
function isAudio(response: Response | undefined): response is Response {
  return Boolean(
    response?.status === 200 && response.headers.get('Content-Type')?.startsWith('audio/'),
  )
}

/** Mène `work` sur chaque élément, `PARALLEL` à la fois ; la première erreur arrête tout. */
async function each<T>(items: readonly T[], work: (item: T) => Promise<void>): Promise<void> {
  const queue = [...items]
  let failed = false
  const worker = async () => {
    for (let item = queue.shift(); item !== undefined && !failed; item = queue.shift()) {
      try {
        await work(item)
      } catch (error) {
        failed = true
        throw error
      }
    }
  }
  await Promise.all(Array.from({ length: PARALLEL }, worker))
}

/** Les adresses de `urls` qui ne sont pas encore dans le cache. */
export async function missingAudio(urls: readonly string[]): Promise<string[]> {
  const cache = await caches.open(AUDIO_CACHE)
  const present = await Promise.all(urls.map(async (url) => isAudio(await cache.match(url))))
  return urls.filter((_, n) => !present[n])
}

/** Taille totale de `urls`, demandée au serveur sans rien télécharger. */
export async function audioSize(urls: readonly string[], signal: AbortSignal): Promise<number> {
  let bytes = 0
  await each(urls, async (url) => {
    const response = await fetch(url, { method: 'HEAD', signal })
    const length = Number(response.headers.get('Content-Length'))
    if (!isAudio(response) || !(length > 0)) throw new Error(`Taille inconnue : ${url}`)
    bytes += length
  })
  return bytes
}

/**
 * Télécharge `urls` dans le cache. Un fichier rangé le reste, même après une annulation ou une
 * coupure : la fois suivante, il ne manque que les autres.
 */
export async function downloadAudio(
  urls: readonly string[],
  signal: AbortSignal,
  onFile: () => void,
): Promise<void> {
  const cache = await caches.open(AUDIO_CACHE)
  await each(urls, async (url) => {
    // Une réponse qui n'est pas de l'audio, rangée par une version d'avant : le service worker la
    // rendrait encore à la place du fichier
    await cache.delete(url)
    const response = await fetch(url, { signal })
    if (!isAudio(response)) throw new Error(`Fichier audio introuvable : ${url}`)
    await cache.put(url, response)
    signal.throwIfAborted()
    onFile()
  })
}
