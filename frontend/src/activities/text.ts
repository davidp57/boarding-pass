// Textes des activités : trous `[mot]` des répliques, mélange des propositions.
// Logique d'affichage sans règle de jeu ; les règles vivent dans `core/`.

import { drawSeeded } from '@/core/bonus/shuffle'

export interface Segment {
  text: string
  /** Ce morceau est un trou `[texte]` de la réplique. */
  gap: boolean
}

const GAP = /\[([^\]]+)\]/g

/** Découpe une réplique en morceaux de texte et trous, dans l'ordre. */
export function segments(en: string): Segment[] {
  const parts: Segment[] = []
  let last = 0
  for (const match of en.matchAll(GAP)) {
    const index = match.index
    if (index > last) parts.push({ text: en.slice(last, index), gap: false })
    parts.push({ text: match[1]!, gap: true })
    last = index + match[0].length
  }
  if (last < en.length) parts.push({ text: en.slice(last), gap: false })
  return parts
}

/** La réplique telle qu'on la dit : les crochets des trous retirés. */
export function plain(en: string): string {
  return en.replace(GAP, '$1')
}

/** Mélange une liste ; une même graine donne toujours le même ordre. */
export function shuffled<T>(items: readonly T[], seed: string): T[] {
  return drawSeeded(items, items.length, seed)
}

/** Graine d'un tirage neuf, quand l'activité n'en reçoit pas. */
export function freshSeed(): string {
  return `${Date.now()}-${Math.random()}`
}
