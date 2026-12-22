// Jugement d'un mot isolé du dictionnaire (voir docs/architecture.md, « Mot isolé »). Le serveur
// compare le mot attendu à ses voisins par le son (« ship » pour « sheep ») et rend une marge ;
// l'exigence de prononciation dit quelle marge suffit. Pur, comme le comparateur de phrases.

import { type MatchResult, THRESHOLDS } from './match'

/** Jugement rendu par le serveur (`AsrResult.word`). */
export interface WordVerdict {
  /**
   * Avance du mot attendu sur son meilleur voisin, en log-vraisemblance : négative quand un
   * voisin va mieux, `null` quand autre chose a été dit.
   */
  margin: number | null
  /** Ce qui a été entendu : le mot attendu, un voisin, ou autre chose. */
  heard: string
}

/**
 * Marge que vaut un écart de seuil d'exigence. En souple (0,6), un voisin peut dépasser le mot
 * de 2 au plus ; en normale (0,75), le mot doit faire au moins aussi bien ; en stricte (0,9), il
 * doit dépasser son voisin de 2. Réglé avec `scripts/bench_words.py`.
 */
const SCORE_PER_MARGIN = 0.075

/** Score d'une marge, entre 0 et 1, sur l'échelle des seuils d'exigence (`THRESHOLDS`). */
export function marginScore(margin: number | null): number {
  if (margin === null) return 0
  const score = THRESHOLDS.normal + SCORE_PER_MARGIN * margin
  return Math.round(Math.min(1, Math.max(0, score)) * 1e6) / 1e6
}

/** Compare le jugement du serveur au seuil de l'exigence, comme `matchUtterance` une phrase. */
export function matchWord(expected: string, verdict: WordVerdict, threshold: number): MatchResult {
  const score = marginScore(verdict.margin)
  const ok = score >= threshold
  const words = verdict.heard.split(/\s+/).filter(Boolean)
  if (verdict.margin === null) {
    const heard = words.map((text) => ({ text, close: false }))
    return { score, ok, missing: [expected.toLowerCase()], heard }
  }
  // Le mot attendu l'emporte : validé, il est parfait ; refusé (exigence stricte), il n'y a pas
  // d'autre mot à montrer
  if (verdict.margin >= 0) return { score: ok ? 1 : score, ok, missing: [], heard: [] }
  return { score, ok, missing: [], heard: words.map((text) => ({ text, close: true })) }
}
