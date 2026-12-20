// Réglages des activités, partagés avec leurs tests.

/** Identifiants du quiz d'écoute dans le journal : un par sens. */
export const QUIZ_IDS = { listening: 'listening', reverse: 'listening-reverse' } as const

/** Propositions d'une question du quiz d'écoute (règle de `core/answers`). */
export { OPTION_COUNT } from '@/core/answers'

/** Pause après une réplique réussie de la scène, le temps de voir « Parfait ! ». */
export const AFTER_SUCCESS_MS = 900
