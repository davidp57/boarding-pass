// Formes échangées avec l'API (voir docs/api.md), en camelCase comme le JSON.

import type { LevelId } from '@/core/levels'
import type { PronunciationSetting } from '@/core/match'
import type { Genre, RewardLike } from '@/core/state'

export type Role = 'admin' | 'learner'

export interface Account {
  id: number
  /**
   * Identifiant aléatoire du compte : nomme sa base locale. Absent d'un compte gardé par une
   * version précédente de l'app, et des réponses d'un serveur pas encore à jour.
   */
  publicId?: string
  username: string
  role: Role
  createdAt: string
}

/** Compte vu par l'admin. */
export interface AdminAccount extends Account {
  disabledAt: string | null
  /** Arrivée du dernier événement du journal ; nul : le compte n'a encore rien envoyé. */
  lastActivityAt: string | null
}

export type Level = LevelId
export type Voice = 'en-US' | 'en-GB'

export interface Profile {
  displayName: string
  /** Fuseau IANA, par exemple `Europe/Paris`. */
  timezone: string
  level: Level
  /**
   * Thèmes montés au-dessus du niveau du profil (`core/levels.ts`, `targetLevel`).
   * Absent d'un profil gardé en cache par une version précédente de l'app.
   */
  themeLevels?: Record<string, Level>
  /** Propositions de monter refusées : `<thème>:<niveau maîtrisé>` (`core/mastery.ts`). */
  dismissedLevelUps?: string[]
  /**
   * Patrouille choisie (`core/callsign.ts`), nulle tant que l'apprenant n'a pas choisi.
   * Absent d'un profil gardé en cache par une version précédente de l'app.
   */
  callsign?: string | null
  activeThemes: string[]
  voice: Voice
  slowSpeech: boolean
  genre: Genre
  soundsEnabled: boolean
  /** Exigence de prononciation ; `auto` suit le niveau (`core/match.ts`). */
  pronunciation: PronunciationSetting
  rewards: RewardLike[]
  /** Heure, avec fuseau, de la dernière modification ; le dernier qui écrit gagne. */
  updatedAt: string
}

export interface Invitation {
  token: string
  expiresAt: string
}

/** Invitation en cours, sans son lien : le serveur n'en garde que l'empreinte. */
export interface PendingInvitation {
  id: number
  role: Role
  createdAt: string
  expiresAt: string
}

/**
 * Événement relu sur le serveur : celui envoyé par un appareil, plus son numéro d'arrivée.
 * Le serveur ne contrôle que la forme ; `computeState` ignore ce qu'il ne reconnaît pas.
 */
export interface StoredEvent {
  seq: number
  id: string
  ts: string
  type: string
  payload: Record<string, unknown>
}

export interface PostEventsResponse {
  /** Événements présents sur le serveur, reçus maintenant ou avant. */
  accepted: string[]
  rejected: { id: string; reason: string }[]
}

export interface EventsPage {
  events: StoredEvent[]
  nextAfter: number
  hasMore: boolean
}

/** Réponse de `POST /asr` : alternatives reconnues, la plus probable d'abord. */
export interface AsrResult {
  alternatives: string[]
}

/** Erreur de l'app, écrite au journal du serveur (`POST /client-errors`). */
export interface ClientErrorReport {
  message: string
  stack: string
  /** Nom de la route, jamais son adresse : elle peut porter un jeton. */
  route: string
  version: string
  commit: string
}
