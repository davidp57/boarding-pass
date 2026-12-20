// Ce que `computeState` et le moteur de scène lisent du catalogue et du profil.
//
// TODO(TEC-003) : remplacer ces interfaces minimales par les types TypeScript générés depuis le
// schéma Pydantic des thèmes, une fois TEC-003 mergé dans `develop`. Les types générés devraient
// s'y substituer sans changement d'appel : ils portent au moins ces champs.

import type { Genre } from './accorder'

export interface WordLike {
  id: string
}

export interface ChoiceLike {
  en: string
  fr: string
  /** Id de la ligne où reprend le dialogue après ce choix. */
  next: string
}

export interface LineLike {
  id: string
  role: string
  en: string
  fr: string
  /** Embranchements proposés à l'apprenant ; la ligne est alors forcément la sienne. */
  choices?: ChoiceLike[]
  /** Saut vers une autre ligne ; sans `next`, le dialogue suit l'ordre de `lines`. */
  next?: string
}

export interface RoleLike {
  id: string
  name?: string
  learner?: boolean
}

export interface DialogueLike {
  id: string
  roles: RoleLike[]
  lines: LineLike[]
}

export interface MissionLike {
  id: string
  label: string
  type: string
  target: number
  dialogueId?: string
}

export interface ThemeLike {
  id: string
  words: WordLike[]
  dialogues: DialogueLike[]
  missions: MissionLike[]
}

export interface CatalogLike {
  themes: ThemeLike[]
}

/** Récompense réelle fixée dans le profil (« soirée resto à 1000 XP »). */
export interface RewardLike {
  id: string
  label: string
  xp: number
}

// TODO(TEC-002) : aligner sur le profil exposé par l'API une fois le front branché.
export interface ProfileLike {
  id: string
  /** Fuseau IANA, par exemple `Europe/Paris`. */
  timezone: string
  genre: Genre
  activeThemes: string[]
  rewards: RewardLike[]
}
