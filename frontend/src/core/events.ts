// Types des événements du journal (voir docs/architecture.md, « Journal d'événements »).
// Le journal est la seule source de l'état du jeu : ces types sont le contrat entre les
// activités qui produisent les événements et `computeState` qui les relit.

export const EVENT_TYPES = [
  'word_said',
  'word_reviewed',
  'quiz_answered',
  'quiz_completed',
  'dialogue_completed',
  'scene_played',
  'challenge_completed',
  'session_completed',
  'reward_claimed',
] as const

export type EventType = (typeof EVENT_TYPES)[number]

export interface WordSaidPayload {
  themeId: string
  wordId: string
  ok: boolean
  /** Bouton « Je l'ai dit » à la place du micro. */
  selfAssessed?: boolean
}

export interface WordReviewedPayload {
  themeId: string
  wordId: string
  ok: boolean
  selfAssessed?: boolean
}

export interface QuizAnsweredPayload {
  themeId: string
  quizId: string
  questionId: string
  ok: boolean
}

export interface QuizCompletedPayload {
  themeId: string
  quizId: string
  correct: number
  total: number
}

export interface DialoguePayload {
  themeId: string
  dialogueId: string
}

export interface ChallengeCompletedPayload {
  themeId: string
}

export type SessionCompletedPayload = Record<string, never>

export interface RewardClaimedPayload {
  rewardId: string
}

export interface PayloadByType {
  word_said: WordSaidPayload
  word_reviewed: WordReviewedPayload
  quiz_answered: QuizAnsweredPayload
  quiz_completed: QuizCompletedPayload
  dialogue_completed: DialoguePayload
  scene_played: DialoguePayload
  challenge_completed: ChallengeCompletedPayload
  session_completed: SessionCompletedPayload
  reward_claimed: RewardClaimedPayload
}

interface EventOf<T extends EventType> {
  /** UUID v4 créé par le client ; un même id n'est compté qu'une fois. */
  id: string
  /** Horodatage ISO 8601 avec décalage, pris sur l'appareil. */
  ts: string
  type: T
  payload: PayloadByType[T]
}

export type GameEvent = { [T in EventType]: EventOf<T> }[EventType]

export function isEventType(value: string): value is EventType {
  return (EVENT_TYPES as readonly string[]).includes(value)
}
