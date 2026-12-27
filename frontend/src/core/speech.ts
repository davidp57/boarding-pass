// Textes lus à voix haute : leur clé dans l'index des fichiers audio, et ceux d'un contenu.
// Pur, et sans alias : la construction s'en sert aussi, pour découper l'index (`vite/content.ts`).

/** Phrases de l'interface qui ont leur fichier : elles se lisent avant d'ouvrir un thème. */
export const APP_PHRASES: readonly string[] = ['Nice to meet you!', 'breakfast']

/** Clé d'un texte : trous `[mot]` ouverts, espaces resserrés (même règle que le générateur). */
export function speechKey(text: string): string {
  return text
    .replace(/\[([^\]]+)\]/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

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
