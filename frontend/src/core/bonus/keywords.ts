// Réponse libre acceptée par mots-clés (BIZ-014, BIZ-015) : l'apprenant répond avec ses mots,
// la réponse passe si elle contient une variante de chaque groupe de mots-clés attendu.
// Les deux côtés passent par la normalisation du comparateur (`normalize` de `match.ts`), et un
// mot-clé écorché passe s'il est assez proche (`wordSimilarity`, même seuil que les phrases).

import type { Slang } from '@/types/generated/theme'

import { DEFAULT_THRESHOLD, normalize } from '../match'
import { wordSimilarity } from '../phonetic'

/** Groupes de mots-clés : une variante de chaque groupe doit se trouver dans la réponse. */
export type KeywordGroups = readonly (readonly string[])[]

export interface KeywordResult {
  ok: boolean
  /** Index des groupes retrouvés dans la meilleure alternative. */
  matched: number[]
  /** Index des groupes absents de la meilleure alternative, pour l'aide. */
  missing: number[]
  /** Alternative reconnue qui retrouve le plus de groupes ; `''` sans alternative. */
  heard: string
}

/**
 * Jusqu'à cette longueur, un mot-clé doit être dit exactement (ou par un homophone) : entre mots
 * courts, une lettre change le sens (« here » et « there », « yes » et « yet »).
 */
export const SHORT_KEYWORD = 4

/**
 * Le mot entendu vaut le mot-clé : exact, homophone, ou, pour un mot long, assez proche et de
 * même première lettre. Changer la première lettre change le sens bien plus souvent qu'un accent
 * ne le fait (« there » et « where », « right » et « night ») ; « walkout » pour « workout » passe.
 */
function keywordHeard(heard: string, keyword: string, threshold: number): boolean {
  const similarity = wordSimilarity(heard, keyword)
  if (similarity >= 1) return true
  if (keyword.length <= SHORT_KEYWORD || heard[0] !== keyword[0]) return false
  return similarity >= threshold
}

/** La suite de mots `needle` apparaît d'un bloc dans `words` (voir `keywordHeard`). */
function containsSequence(words: string[], needle: string[], threshold: number): boolean {
  if (needle.length === 0) return false
  for (let i = 0; i + needle.length <= words.length; i++) {
    if (needle.every((word, j) => keywordHeard(words[i + j]!, word, threshold))) return true
  }
  return false
}

/**
 * Ajoute à chaque variante qui est un mot de jargon sa forme longue et ses lettres épelées :
 * `gg` accepte aussi `good game` et `g g`, ce que rend la reconnaissance vocale.
 */
export function expandSlang(groups: KeywordGroups, slang: readonly Slang[]): string[][] {
  const byShort = new Map(slang.map((s) => [s.short, s]))
  return groups.map((group) => {
    const variants = new Set<string>()
    for (const variant of group) {
      variants.add(variant)
      const term = byShort.get(variant)
      if (term) {
        variants.add(normalize(term.long).join(' '))
        variants.add(term.short.split('').join(' '))
      }
    }
    return [...variants]
  })
}

/**
 * Compare une réponse libre (les alternatives de la reconnaissance) aux groupes attendus.
 * `threshold` : proximité minimale d'un mot-clé écorché (seuil de l'exigence, `THRESHOLDS`).
 */
export function matchKeywords(
  groups: KeywordGroups,
  alternatives: readonly string[],
  threshold: number = DEFAULT_THRESHOLD,
): KeywordResult {
  const needles = groups.map((group) => group.map((variant) => normalize(variant)))
  let best: KeywordResult = {
    ok: false,
    matched: [],
    missing: groups.map((_, index) => index),
    heard: alternatives[0] ?? '',
  }
  for (const alternative of alternatives) {
    const words = normalize(alternative)
    const matched: number[] = []
    const missing: number[] = []
    needles.forEach((variants, index) =>
      (variants.some((needle) => containsSequence(words, needle, threshold))
        ? matched
        : missing
      ).push(index),
    )
    if (matched.length > best.matched.length) {
      best = { ok: missing.length === 0, matched, missing, heard: alternative }
    }
  }
  return best
}
