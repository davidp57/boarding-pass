// Départage à la voix des répliques d'une roue de dialogue (BIZ-016) : l'apprenant dit une des
// trois répliques, le comparateur de `match.ts` donne un score à chacune.
// Une réplique nettement en tête est choisie ; deux répliques trop proches, ou un score moyen,
// laissent un doute : l'interface propose alors les deux plus proches, à toucher.

import { DEFAULT_THRESHOLD, matchUtterance } from '../match'

/** Sous ce score, aucune réplique ne ressemble à ce qui a été dit : il faut redire. */
export const CHOICE_DOUBT_MIN = 0.4
/** Écart minimal entre la meilleure réplique et la suivante pour choisir sans demander. */
export const CHOICE_MARGIN = 0.2

export type ChoicePick =
  | { kind: 'picked'; index: number }
  /** Les deux répliques les plus proches, la meilleure d'abord. */
  | { kind: 'doubt'; candidates: [number, number] }
  | { kind: 'none' }

export interface ChoiceResult {
  pick: ChoicePick
  /** Score de chaque réplique, dans l'ordre de la roue. */
  scores: number[]
}

/** `threshold` : seuil de validation de l'exigence de prononciation (`THRESHOLDS`). */
export function pickChoice(
  choices: readonly { en: string }[],
  alternatives: readonly string[],
  threshold: number = DEFAULT_THRESHOLD,
): ChoiceResult {
  const scores = choices.map((choice) => matchUtterance(choice.en, [...alternatives]).score)
  // Classement par score décroissant ; à égalité, l'ordre de la roue.
  const ranked = scores
    .map((score, index) => ({ score, index }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
  const [best, second] = ranked
  if (!best || best.score < CHOICE_DOUBT_MIN) return { pick: { kind: 'none' }, scores }
  if (!second) {
    return {
      pick: best.score >= threshold ? { kind: 'picked', index: best.index } : { kind: 'none' },
      scores,
    }
  }
  if (best.score >= threshold && best.score - second.score >= CHOICE_MARGIN) {
    return { pick: { kind: 'picked', index: best.index }, scores }
  }
  return { pick: { kind: 'doubt', candidates: [best.index, second.index] }, scores }
}
