// Ce que `computeState` lit du catalogue et du profil.
// Les types de thème viennent du schéma (`@/types/generated/theme`, générés depuis le modèle
// Pydantic) ; `computeState` n'en exige que les champs qu'il lit, pour garder des tests courts.
// Le catalogue réel se passe tel quel : `computeState(events, profile, themes, today)`, avec
// `themes` de `@/content/themes` (les sommaires, tous niveaux).

import type { Mission, Word } from '@/types/generated/theme'
import type { LevelChoice, Leveled } from '@/core/levels'

import type { Genre } from './accorder'

/** Partie d'un niveau que lit `computeState`. */
export interface CatalogLevel {
  words: readonly Pick<Word, 'id'>[]
  missions: readonly Mission[]
}

/** Partie d'un thème que lit `computeState` : ses niveaux. Un fichier de thème convient. */
export type CatalogTheme = Leveled<CatalogLevel>

export type Catalog = readonly CatalogTheme[]

/**
 * Mission tirée au jour : celles des thèmes, plus les génériques du jeu, qui comptent aussi les
 * révisions (`words_reviewed`) et l'XP du jour (`xp_earned`).
 */
export type GameMission = Omit<Mission, 'type'> & {
  type: Mission['type'] | 'words_reviewed' | 'xp_earned'
}

/** Récompense réelle fixée dans le profil (« soirée resto à 1000 XP »). */
export interface RewardLike {
  id: string
  label: string
  xp: number
}

// Le profil de l'API (`Profile`) convient tel quel, complété de l'`id` du compte : le store
// `game` passe `{ ...profile, id: String(account.id) }`.
export interface ProfileLike extends LevelChoice {
  id: string
  /** Fuseau IANA, par exemple `Europe/Paris`. */
  timezone: string
  genre: Genre
  activeThemes: string[]
  rewards: RewardLike[]
}
