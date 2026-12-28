// Ce qui manquait à une phrase dite au micro (voir docs/architecture.md, « Dire la phrase ») : les
// mots cités par le message, et ceux que l'écran marque. Un mot est toujours cité comme la phrase
// l'écrit (« they'd »), jamais sous sa forme normalisée (« they would »). Pur.

/** Un mot de la phrase, tel qu'elle l'écrit, sans la ponctuation qui l'entoure. */
interface Written {
  start: number
  end: number
  /** Un signe seul (« – ») n'est pas un mot : il ne sépare pas deux mots qui se suivent. */
  empty: boolean
}

/** Les mots de la phrase, coupés aux espaces : leurs places sont celles de `MatchResult.missing`. */
function writtenWords(text: string): Written[] {
  return [...text.matchAll(/\S+/g)].map((found) => {
    const lead = /^[^\p{L}\p{N}]*/u.exec(found[0])![0].length
    const tail = /[^\p{L}\p{N}]*$/u.exec(found[0])![0].length
    const empty = lead === found[0].length
    const start = found.index + (empty ? 0 : lead)
    const end = found.index + found[0].length - (empty ? 0 : tail)
    return { start, end, empty }
  })
}

/** Au plus ce nombre de mots manquants cités ; au-delà, le message dit « une partie ». */
const MAX_QUOTED = 2

/**
 * Comment dire ce qui manquait :
 * - `quote` : un ou deux mots qui se suivent, à citer ;
 * - `part` : davantage, ou des mots séparés, à marquer dans la phrase affichée ;
 * - `null` : rien ne manquait, ou rien n'a été reconnu (marquer toute la phrase ne dirait rien).
 */
export type MissingHint = { kind: 'quote'; text: string } | { kind: 'part' } | null

export function missingHint(phrase: string, missing: readonly number[]): MissingHint {
  if (missing.length === 0) return null
  const words = writtenWords(phrase)
  if (words.every((word, index) => word.empty || missing.includes(index))) return null
  const first = missing[0]!
  const last = missing[missing.length - 1]!
  const together = words
    .slice(first, last + 1)
    .every((word, offset) => word.empty || missing.includes(first + offset))
  if (missing.length > MAX_QUOTED || !together) return { kind: 'part' }
  return { kind: 'quote', text: phrase.slice(words[first]!.start, words[last]!.end) }
}

/** Les mots manquants comme la phrase les écrit, une suite par groupe : « that was a », « one more ». */
export function missingGroups(phrase: string, missing: readonly number[]): string[] {
  return missingRanges(phrase, missing).map(([start, end]) => phrase.slice(start, end))
}

function missingRanges(phrase: string, missing: readonly number[]): [number, number][] {
  const words = writtenWords(phrase)
  const ranges: [number, number][] = []
  let previous = -2
  for (const index of missing) {
    const word = words[index]
    if (!word) continue
    if (index === previous + 1) ranges[ranges.length - 1]![1] = word.end
    else ranges.push([word.start, word.end])
    previous = index
  }
  return ranges
}

/** Un bout de la phrase affichée, avec le morceau d'où il vient. */
export interface MissingPiece {
  text: string
  /** Rang du morceau (`parts`) dont ce bout fait partie. */
  part: number
  missing: boolean
}

/**
 * Découpe la phrase affichée, déjà en morceaux (avant le mot appris, le mot, après), aux bords des
 * mots manquants. Les bouts recollés redonnent la phrase.
 */
export function markMissing(parts: readonly string[], missing: readonly number[]): MissingPiece[] {
  const ranges = missingRanges(parts.join(''), missing)
  const pieces: MissingPiece[] = []
  let offset = 0
  parts.forEach((text, part) => {
    const end = offset + text.length
    const inside = ranges.flat().filter((at) => at > offset && at < end)
    const cuts = [...new Set([offset, ...inside, end])]
    for (let n = 0; n + 1 < cuts.length; n++) {
      const [from, to] = [cuts[n]!, cuts[n + 1]!]
      pieces.push({
        text: text.slice(from - offset, to - offset),
        part,
        missing: ranges.some(([a, b]) => a <= from && to <= b),
      })
    }
    offset = end
  })
  return pieces
}
