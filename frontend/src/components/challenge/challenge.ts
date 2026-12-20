// Logique pure d'une manche du Défi à deux : file de questions, « Réussi » et « Encore ».
// Une question marquée « Encore » repasse en fin de file ; le score ne compte que les questions
// réussies du premier coup.

import type { ChallengeQuestion } from '@/types/generated/theme'

export interface Round {
  /** Questions restant à poser, la courante en tête. */
  queue: readonly ChallengeQuestion[]
  total: number
  /** Réussies du premier coup. */
  first: number
  /** Questions déjà passées en « Encore » au moins une fois. */
  retried: ReadonlySet<ChallengeQuestion>
}

export function startRound(questions: readonly ChallengeQuestion[]): Round {
  return { queue: questions, total: questions.length, first: 0, retried: new Set() }
}

export function isDone(round: Round): boolean {
  return round.queue.length === 0
}

/** Questions validées jusqu'ici (pour la barre d'étapes). */
export function answered(round: Round): number {
  return round.total - round.queue.length
}

export function succeed(round: Round): Round {
  const [current, ...rest] = round.queue
  if (!current) return round
  const first = round.retried.has(current) ? round.first : round.first + 1
  return { ...round, queue: rest, first }
}

export function retry(round: Round): Round {
  const [current, ...rest] = round.queue
  if (!current) return round
  return { ...round, queue: [...rest, current], retried: new Set(round.retried).add(current) }
}
