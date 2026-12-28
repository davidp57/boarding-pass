// Niveaux d'un thème (schéma v2, voir docs/architecture.md, « Niveaux ») : débutant, intermédiaire,
// avancé, sur l'échelle européenne A1, A2, B1. Un fichier de thème porte un bloc par niveau ;
// les activités jouent un « thème à un niveau » (`Theme`), soit l'identité du thème plus le
// contenu d'un niveau. Pur : ni Vue ni navigateur.

import type { Theme as ThemeFile, ThemeLevel } from '@/types/generated/theme'

export type { ThemeFile, ThemeLevel }

/** Niveaux, du plus facile au plus difficile. */
export const LEVELS = ['beginner', 'intermediate', 'advanced'] as const

export type LevelId = (typeof LEVELS)[number]

/** Niveau de l'échelle européenne (CECRL) que vise chaque niveau. */
export const LEVEL_CODES: Record<LevelId, string> = {
  beginner: 'A1',
  intermediate: 'A2',
  advanced: 'B1',
}

export const LEVEL_LABELS: Record<LevelId, string> = {
  beginner: 'Débutant',
  intermediate: 'Intermédiaire',
  advanced: 'Avancé',
}

/** Un thème vu à un niveau : ce que jouent les activités. */
export type Theme = Pick<ThemeFile, 'id' | 'title' | 'emoji' | 'tags'> &
  ThemeLevel & { level: LevelId }

/** Ce qu'il faut d'un thème pour raisonner sur ses niveaux. Un `ThemeFile` convient. */
export interface Leveled<T> {
  id: string
  levels: Partial<Record<LevelId, T>>
}

/** Ce que le profil dit des niveaux : le sien, et ceux montés thème par thème. */
export interface LevelChoice {
  level?: LevelId
  /** Thèmes montés au-dessus du niveau du profil (proposition de BIZ-024). */
  themeLevels?: Readonly<Record<string, LevelId>>
}

export function levelRank(level: LevelId): number {
  return LEVELS.indexOf(level)
}

export function isLevel(value: unknown): value is LevelId {
  return typeof value === 'string' && (LEVELS as readonly string[]).includes(value)
}

/** Niveau au-dessus, ou `undefined` en avancé. */
export function nextLevel(level: LevelId): LevelId | undefined {
  return LEVELS[levelRank(level) + 1]
}

/** Niveaux écrits d'un thème, du plus facile au plus difficile. */
export function levelsOf<T>(theme: Leveled<T>): LevelId[] {
  return LEVELS.filter((level) => theme.levels[level] !== undefined)
}

/**
 * Niveau visé pour un thème : celui du profil, ou celui où le thème a été monté s'il est plus
 * haut. Monter le profil au-dessus d'un thème monté l'emporte donc aussi.
 */
export function targetLevel(themeId: string, choice: LevelChoice): LevelId {
  const profile = choice.level ?? 'beginner'
  const theme = choice.themeLevels?.[themeId]
  return theme !== undefined && levelRank(theme) > levelRank(profile) ? theme : profile
}

/**
 * Niveau joué d'un thème : le niveau visé s'il est écrit ; sinon le plus proche en dessous
 * (le plus difficile qui reste plus facile), à défaut le plus proche au-dessus.
 * `undefined` seulement pour un thème sans aucun niveau (refusé par le validateur).
 */
export function playLevel<T>(theme: Leveled<T>, choice: LevelChoice): LevelId | undefined {
  const target = targetLevel(theme.id, choice)
  const present = levelsOf(theme)
  if (present.includes(target)) return target
  const below = present.filter((level) => levelRank(level) < levelRank(target))
  return below[below.length - 1] ?? present[0]
}

/** Le thème `file` vu au niveau `level`, ou `undefined` si ce niveau n'est pas écrit. */
export function themeAt(file: ThemeFile, level: LevelId): Theme | undefined {
  const content = file.levels[level]
  if (!content) return undefined
  return { id: file.id, title: file.title, emoji: file.emoji, tags: file.tags, level, ...content }
}

/**
 * Tous les niveaux d'un thème mis bout à bout : pour retrouver un mot ou un dialogue cité par le
 * journal, quel que soit son niveau (révisions, progrès). Les identifiants sont uniques dans le
 * thème, tous niveaux confondus. `level` vaut le premier niveau écrit.
 */
export function allLevels(file: ThemeFile): Theme {
  const blocks = levelsOf(file).map((level) => file.levels[level]!)
  const couchMission = blocks.find((block) => block.couchMission)?.couchMission
  return {
    id: file.id,
    title: file.title,
    emoji: file.emoji,
    tags: file.tags,
    level: levelsOf(file)[0] ?? 'beginner',
    // Un thème a au moins un niveau, et un niveau au moins un mot (validateur)
    words: blocks.flatMap((block) => block.words) as ThemeLevel['words'],
    dialogues: blocks.flatMap((block) => block.dialogues),
    challenge: blocks.flatMap((block) => block.challenge),
    missions: blocks.flatMap((block) => block.missions),
    chains: blocks.flatMap((block) => block.chains ?? []),
    chats: blocks.flatMap((block) => block.chats ?? []),
    slang: blocks.flatMap((block) => block.slang ?? []),
    ...(couchMission ? { couchMission } : {}),
  }
}

/** Affichage de la prononciation approchée selon le niveau joué. */
export type PronDisplay = 'shown' | 'hidden' | 'none'

/**
 * Débutant : affichée. Intermédiaire : cachée, un geste l'affiche. Avancé : absente.
 */
export function pronDisplay(level: LevelId): PronDisplay {
  return level === 'beginner' ? 'shown' : level === 'intermediate' ? 'hidden' : 'none'
}
