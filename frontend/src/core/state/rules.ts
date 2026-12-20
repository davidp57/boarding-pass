// Valeurs des règles de jeu (voir docs/architecture.md, « Gamification » et « Répétition espacée »).
// Changer une valeur ici recalcule tout l'historique : l'état sort du journal.

import type { GameMission } from './catalog'

export const XP = {
  wordSaid: 3,
  fiveWordsBonus: 10,
  quizAnswer: 5,
  quizCompleted: 10,
  dialogueCompleted: 20,
  scenePlayed: 25,
  challengeCompleted: 30,
  // Activités bonus
  sprintCompleted: 15,
  sprintRecord: 5,
  shadowing: 5,
  couchPhrase: 10,
  chainCompleted: 20,
  chatCompleted: 20,
  questCompleted: 25,
  questEnding: 10,
} as const

export const WORDS_BONUS_COUNT = 5
export const XP_PER_LEVEL = 100

/** Titres par niveau, avec leurs groupes d'accord ; au-delà du dernier, il se numérote. */
export const LEVEL_TITLES = [
  'Touriste',
  '{Voyageur|Voyageuse|Voyageur·se}',
  '{Explorateur|Exploratrice|Explorateur·rice}',
  '{Aventurier|Aventurière|Aventurier·ère}',
  '{Globe-trotteur|Globe-trotteuse|Globe-trotteur·se}',
  '{Ambassadeur|Ambassadrice|Ambassadeur·rice}',
] as const

/** Délai en jours avant la révision suivante, par boîte Leitner (1 à 5). */
export const LEITNER_DELAYS = [0, 1, 3, 7, 14] as const
export const LEITNER_BOXES = LEITNER_DELAYS.length
/** Délai d'un mot acquis (sorti de la boîte 5 réussie). */
export const ACQUIRED_DELAY = 30

export const MISSIONS_MIN = 3
export const MISSIONS_MAX = 5

/** Missions proposées quels que soient les thèmes actifs. */
export const GENERIC_MISSIONS: GameMission[] = [
  { id: 'say-5-words', label: 'Dis 5 mots', type: 'words_said', target: 5 },
  { id: 'say-10-words', label: 'Dis 10 mots', type: 'words_said', target: 10 },
  { id: 'review-5-words', label: 'Révise 5 mots', type: 'words_reviewed', target: 5 },
  { id: 'finish-quiz', label: 'Termine un quiz', type: 'quiz_completed', target: 1 },
  { id: 'play-scene', label: 'Joue une scène', type: 'scene_played', target: 1 },
  { id: 'earn-50-xp', label: 'Gagne 50 XP', type: 'xp_earned', target: 50 },
]

export const BADGE_IDS = [
  'first-word',
  'words-10',
  'words-50',
  'theme-complete',
  'quiz-perfect',
  'check-in',
  'streak-3',
  'streak-7',
  'streak-30',
  'xp-500',
  'xp-1000',
] as const

export type BadgeId = (typeof BADGE_IDS)[number]

export const WORD_BADGES: [BadgeId, number][] = [
  ['first-word', 1],
  ['words-10', 10],
  ['words-50', 50],
]
export const STREAK_BADGES: [BadgeId, number][] = [
  ['streak-3', 3],
  ['streak-7', 7],
  ['streak-30', 30],
]
export const XP_BADGES: [BadgeId, number][] = [
  ['xp-500', 500],
  ['xp-1000', 1000],
]

/** Le tampon « check-in réussi » : le dialogue d'arrivée à l'hôtel, en trous ou joué. */
export const CHECK_IN = { themeId: 'travel-airport-hotel', dialogueId: 'seoul-check-in' } as const
