// Audio d'un thème, ou du dictionnaire, téléchargé d'avance (voir docs/architecture.md, « Hors ligne »). Les fichiers vont
// dans le cache que le service worker lit déjà (`vite.config.ts`, cache `audio`) : une fois rangés,
// ils se jouent sans réseau, sans rien changer à la lecture.

import { audioUrl, themeSpeechKeys } from './audio'

/** Nom du cache du service worker ; le même que `cacheName` dans `vite.config.ts`. */
export const AUDIO_CACHE = 'audio'
/** Téléchargements menés de front : assez pour aller vite, sans gêner une lecture en cours. */
const PARALLEL = 6
/**
 * Fichiers dont la taille se demande un par un, au plus. Un thème en a moins ; le dictionnaire en a
 * 2 000, et autant de questions au serveur prendraient presque le temps du téléchargement.
 */
export const MAX_SIZED = 250
/** Fichiers interrogés au-delà : la taille est alors une estimation. */
const SAMPLE = 100

/** Ce navigateur sait garder des fichiers. */
export function canStoreAudio(): boolean {
  return typeof globalThis.caches !== 'undefined'
}

/**
 * Adresses des fichiers audio de `content` (un thème à un niveau, ou les mots du dictionnaire) pour
 * `accent`, sans doublon.
 */
export function contentAudioUrls(content: unknown, accent: string): string[] {
  const urls = themeSpeechKeys(content).flatMap((key) => audioUrl(key, accent) ?? [])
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

/** Le fichier est sur l'appareil. Un cache illisible compte comme vide. */
export async function isAudioStored(url: string): Promise<boolean> {
  if (!canStoreAudio()) return false
  try {
    return isAudio(await (await caches.open(AUDIO_CACHE)).match(url))
  } catch {
    return false
  }
}

/** Les adresses de `urls` qui ne sont pas encore dans le cache. */
export async function missingAudio(urls: readonly string[]): Promise<string[]> {
  const cache = await caches.open(AUDIO_CACHE)
  const present = await Promise.all(urls.map(async (url) => isAudio(await cache.match(url))))
  return urls.filter((_, n) => !present[n])
}

/**
 * Échantillon réparti sur toute la liste. Le pas suit le nombre d'or : un pas régulier tomberait sur
 * les mots seuls, ou sur leurs phrases, qui alternent et n'ont pas le même poids.
 */
function sample(urls: readonly string[]): string[] {
  const at = (n: number) => Math.floor(((n * 0.6180339887) % 1) * urls.length)
  return [...new Set(Array.from({ length: SAMPLE }, (_, n) => urls[at(n)]!))]
}

/**
 * Taille totale de `urls`, demandée au serveur sans rien télécharger ; une estimation au-delà de
 * `MAX_SIZED` fichiers.
 */
export async function audioSize(urls: readonly string[], signal: AbortSignal): Promise<number> {
  const asked = urls.length > MAX_SIZED ? sample(urls) : urls
  let bytes = 0
  await each(asked, async (url) => {
    const response = await fetch(url, { method: 'HEAD', signal })
    const length = Number(response.headers.get('Content-Length'))
    if (!isAudio(response) || !(length > 0)) throw new Error(`Taille inconnue : ${url}`)
    bytes += length
  })
  return (bytes / (asked.length || 1)) * urls.length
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
