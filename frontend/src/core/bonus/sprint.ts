// Phrase la plus rapide (BIZ-011) : une série de 5 phrases du thème, chacune dite le plus vite
// possible et validée au micro. Le record de chaque phrase sort du journal (`computeState`).

import type { Word } from '@/types/generated/theme'

import { drawSeeded } from './shuffle'

export const SPRINT_SIZE = 5
/** Sous ce temps, la mesure n'est pas crédible (double clic, micro déjà ouvert) : ignorée. */
export const SPRINT_MIN_MS = 300
/** Au-delà, l'apprenante a fait autre chose : la phrase ne compte pas pour le record. */
export const SPRINT_MAX_MS = 60_000

/**
 * Tire les phrases d'une série : les expressions (`kind: phrase`) d'abord, complétées par des
 * mots seuls si le thème n'a pas assez d'expressions. Même graine, même série.
 */
export function drawSprint(
  theme: { words: readonly Pick<Word, 'id' | 'kind'>[] },
  seed: string,
): string[] {
  const phrases = theme.words.filter((w) => w.kind === 'phrase').map((w) => w.id)
  const words = theme.words.filter((w) => w.kind !== 'phrase').map((w) => w.id)
  const picked = drawSeeded(phrases, SPRINT_SIZE, `${seed}:phrases`)
  return [...picked, ...drawSeeded(words, SPRINT_SIZE - picked.length, `${seed}:words`)]
}

/** Temps d'une phrase, du signal de départ à la validation du micro ; `null` s'il n'est pas crédible. */
export function sprintTime(startedAt: number, validatedAt: number): number | null {
  const ms = Math.round(validatedAt - startedAt)
  return isSprintTime(ms) ? ms : null
}

export function isSprintTime(ms: unknown): ms is number {
  return typeof ms === 'number' && Number.isFinite(ms) && ms >= SPRINT_MIN_MS && ms <= SPRINT_MAX_MS
}

/**
 * Clé d'un record : `themeId/wordId` pour le mot ou l'expression dite seule, avec `/sentence` en plus
 * pour sa phrase d'exemple (BIZ-044). Une phrase est plus longue : les deux temps ne se comparent pas.
 */
export function sprintKey(themeId: string, wordId: string, sentence = false): string {
  return `${themeId}/${wordId}${sentence ? '/sentence' : ''}`
}

/** Le temps bat le record ; un premier temps établit le record sans le battre. */
export function beatsRecord(record: number | undefined, ms: number): boolean {
  return record !== undefined && ms < record
}
