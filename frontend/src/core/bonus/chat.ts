// Moteur de chat de jeu (BIZ-015) : les messages des coéquipiers arrivent dans l'ordre du
// scénario, chacun après son délai ; un message qui attend une réponse bloque la suite
// jusqu'à ce que l'apprenant réponde au micro ou par « Je l'ai dit ».
// L'interface tient les minuteries : le moteur lui dit quoi attendre et combien de temps.
// L'état est une valeur immuable : chaque pas rend un nouvel état.

import type { ChatMessage, ChatScenario, ExpectedReply, Slang } from '@/types/generated/theme'

import { LEARNER_ROLE } from '../scene'
import { expandSlang, matchKeywords, type KeywordResult } from './keywords'

export interface ChatLine {
  /** Identifiant du coéquipier, ou `you` pour l'apprenant. */
  from: string
  text: string
  /** Message du scénario auquel la ligne appartient (pour une réponse : le message auquel elle répond). */
  messageId: string
  selfAssessed?: boolean
}

export interface ChatState {
  chatId: string
  /** Index du prochain message à afficher. */
  cursor: number
  /** Message qui attend la réponse de l'apprenant. */
  awaiting: string | null
  transcript: ChatLine[]
}

export type ChatStep =
  /** Afficher (et lire) `message` dans `delayMs` millisecondes. */
  | { kind: 'message'; message: ChatMessage; delayMs: number }
  /** L'apprenant doit répondre à `message`. */
  | { kind: 'reply'; message: ChatMessage; reply: ExpectedReply }
  | { kind: 'end' }

export function startChat(chat: ChatScenario): ChatState {
  return { chatId: chat.id, cursor: 0, awaiting: null, transcript: [] }
}

function messageById(chat: ChatScenario, id: string): ChatMessage {
  const message = chat.messages.find((m) => m.id === id)
  if (!message) throw new Error(`Chat ${chat.id} : message inconnu ${id}`)
  return message
}

/** Ce que le chat attend maintenant. */
export function nextChatStep(chat: ChatScenario, state: ChatState): ChatStep {
  if (state.awaiting !== null) {
    const message = messageById(chat, state.awaiting)
    return { kind: 'reply', message, reply: message.reply! }
  }
  const message = chat.messages[state.cursor]
  return message ? { kind: 'message', message, delayMs: message.delayMs } : { kind: 'end' }
}

export function isChatFinished(chat: ChatScenario, state: ChatState): boolean {
  return nextChatStep(chat, state).kind === 'end'
}

/** Le message attendu est arrivé : il entre dans le fil, et bloque la suite s'il attend une réponse. */
export function deliverMessage(chat: ChatScenario, state: ChatState): ChatState {
  const step = nextChatStep(chat, state)
  if (step.kind !== 'message') throw new Error(`Chat ${chat.id} : aucun message à afficher`)
  const { message } = step
  return {
    chatId: state.chatId,
    cursor: state.cursor + 1,
    awaiting: message.reply ? message.id : null,
    transcript: [
      ...state.transcript,
      { from: message.player, text: message.en, messageId: message.id },
    ],
  }
}

function answered(state: ChatState, text: string, selfAssessed: boolean): ChatState {
  const line: ChatLine = { from: LEARNER_ROLE, text, messageId: state.awaiting! }
  if (selfAssessed) line.selfAssessed = true
  return { ...state, awaiting: null, transcript: [...state.transcript, line] }
}

/**
 * Donne la réponse reconnue au message en attente. Acceptée, elle s'affiche comme message de
 * l'apprenant et le chat reprend ; refusée, le chat attend toujours.
 */
export function replyToChat(
  chat: ChatScenario,
  state: ChatState,
  alternatives: readonly string[],
  slang: readonly Slang[] = [],
  threshold?: number,
): { state: ChatState; result: KeywordResult } {
  const step = nextChatStep(chat, state)
  if (step.kind !== 'reply') throw new Error(`Chat ${chat.id} : aucune réponse attendue`)
  const result = matchKeywords(expandSlang(step.reply.keywords, slang), alternatives, threshold)
  return { state: result.ok ? answered(state, result.heard, false) : state, result }
}

/** « Je l'ai dit » : la réponse modèle s'affiche comme message de l'apprenant. */
export function confirmChatReply(chat: ChatScenario, state: ChatState): ChatState {
  const step = nextChatStep(chat, state)
  if (step.kind !== 'reply') throw new Error(`Chat ${chat.id} : aucune réponse attendue`)
  return answered(state, step.reply.sample.en, true)
}
