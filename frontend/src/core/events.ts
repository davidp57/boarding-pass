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
  // Activités bonus (lot BONUS)
  'sprint_said',
  'sprint_completed',
  'shadowing_completed',
  'couch_completed',
  'chain_completed',
  'chat_completed',
  'quest_completed',
  // Carnet du dictionnaire (BIZ-055)
  'notebook_added',
  'notebook_removed',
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
  /** « Je donne ma langue au chat » : la réponse a été donnée, le mot part en révision. */
  givenUp?: boolean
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

/** Phrase la plus rapide : une phrase validée au micro, jamais par « Je l'ai dit ». */
export interface SprintSaidPayload {
  themeId: string
  wordId: string
  /** Temps entre le signal de départ et la validation du micro. */
  ms: number
  /** La phrase d'exemple a été dite ; absent quand le mot ou l'expression a été dit seul. */
  sentence?: true
}

export interface SprintCompletedPayload {
  themeId: string
}

/** Shadowing : le passage final, dit seul. */
export interface ShadowingCompletedPayload {
  themeId: string
  wordId: string
  ok: boolean
  selfAssessed?: boolean
}

/** Mission canapé : les phrases de la carte que le partenaire a entendues. */
export interface CouchCompletedPayload {
  themeId: string
  /** Identifiants de mots cochés par le partenaire. */
  heard: string[]
}

export interface ChainCompletedPayload {
  themeId: string
  chainId: string
  /** Au moins une réponse passée par « Je l'ai dit ». */
  selfAssessed?: boolean
}

export interface ChatCompletedPayload {
  themeId: string
  chatId: string
  selfAssessed?: boolean
}

export interface QuestCompletedPayload {
  themeId: string
  dialogueId: string
  /** Ligne de fin atteinte. */
  endingId: string
}

/** Mot mis dans le carnet, ou retiré : un rangement, pas un exercice (ni XP, ni série). */
export interface NotebookPayload {
  /** `dictionary` : seuls les mots du dictionnaire ont une étoile. */
  themeId: string
  wordId: string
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
  sprint_said: SprintSaidPayload
  sprint_completed: SprintCompletedPayload
  shadowing_completed: ShadowingCompletedPayload
  couch_completed: CouchCompletedPayload
  chain_completed: ChainCompletedPayload
  chat_completed: ChatCompletedPayload
  quest_completed: QuestCompletedPayload
  notebook_added: NotebookPayload
  notebook_removed: NotebookPayload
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
