// Proximité de deux mots anglais, pour juger une prononciation (voir docs/architecture.md,
// « Vérification vocale »). La reconnaissance écrit ce que l'apprenant a prononcé : un mot
// écorché sort comme un mot voisin (« walkout » pour « workout »). On mesure ce voisinage par
// les lettres et par le son, et on garde le meilleur des deux.

import { doubleMetaphone } from 'double-metaphone'

/** Distance d'édition (insertion, suppression, substitution d'une lettre). */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  if (a.length === 0) return b.length
  if (b.length === 0) return a.length
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      row.push(Math.min(previous[j]! + 1, row[j - 1]! + 1, previous[j - 1]! + cost))
    }
    previous = row
  }
  return previous[b.length]!
}

/** Ressemblance de deux chaînes, entre 0 et 1 : 1 moins la distance rapportée à la plus longue. */
export function stringSimilarity(a: string, b: string): number {
  const longest = Math.max(a.length, b.length)
  return longest === 0 ? 1 : 1 - levenshtein(a, b) / longest
}

/**
 * Groupes de voyelles prononcés, `y` compté comme voyelle sauf en tête, `e` final muet retiré
 * (« please » : `ea`, « police » : `o`, `i`). Approche grossière d'une syllabe, sans dictionnaire.
 */
export function vowelGroups(word: string): string[] {
  const groups = word.match(/(?!^y)[aeiouy]+/g) ?? []
  // Le `e` final est muet (« please », « police »), sauf seul (« the ») ou après `l` (« table »)
  if (groups.length > 1 && /[^aeiouyl]e$/.test(word) && groups[groups.length - 1] === 'e')
    groups.pop()
  // `y` et `i` sonnent pareil dans une voyelle (« gym », « jim »)
  return groups.map((g) => g.replace(/y/g, 'i'))
}

/**
 * Codes Double Metaphone (principal et alternatif) d'un mot, sans doublon. Un `th` prononcé
 * (code `0`) garde son seul code principal : l'alternatif le lit `t` (« Thomas »), et dire
 * « tank » pour « thank » est justement l'erreur d'accent à signaler.
 */
function codes(word: string): string[] {
  const [primary, alternate] = doubleMetaphone(word)
  return primary === alternate || primary.includes('0') ? [primary] : [primary, alternate]
}

/**
 * Ressemblance par le son, entre 0 et 1. Double Metaphone ne garde que les consonnes : il
 * confond « please » et « police ». Le son ne compte donc qu'entre mots de même nombre de
 * syllabes, et il est pondéré par la ressemblance des voyelles (« sit » et « seat » ont le
 * même code, mais pas la même voyelle).
 */
export function phoneticSimilarity(a: string, b: string): number {
  const vowelsA = vowelGroups(a)
  const vowelsB = vowelGroups(b)
  if (vowelsA.length !== vowelsB.length) return 0
  let best = 0
  for (const codeA of codes(a)) {
    for (const codeB of codes(b)) best = Math.max(best, stringSimilarity(codeA, codeB))
  }
  const vowels = stringSimilarity(vowelsA.join(''), vowelsB.join(''))
  return best * (VOWEL_BASE + (1 - VOWEL_BASE) * vowels)
}

/** Part du score phonétique gardée quand les voyelles n'ont rien de commun. */
const VOWEL_BASE = 0.6

/** Proximité de deux mots normalisés, entre 0 et 1 : le meilleur des lettres et du son. */
export function wordSimilarity(a: string, b: string): number {
  if (a === b) return 1
  return Math.max(stringSimilarity(a, b), phoneticSimilarity(a, b))
}
