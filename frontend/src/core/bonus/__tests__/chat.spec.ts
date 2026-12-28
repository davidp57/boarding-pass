import { describe, expect, it } from 'vitest'

import '@/content/__tests__/loaded'
import { getTheme } from '@/content/themes'
import type { ChatScenario } from '@/types/generated/theme'

import {
  confirmChatReply,
  deliverMessage,
  isChatFinished,
  nextChatStep,
  replyToChat,
  startChat,
  type ChatState,
} from '../chat'

const chat: ChatScenario = {
  id: 'raid',
  title: 'Raid',
  setting: 'Un donjon',
  players: [
    { id: 'moose', name: 'IronMoose' },
    { id: 'sky', name: 'SkyLantern' },
  ],
  messages: [
    {
      id: 'm1',
      player: 'moose',
      en: 'Ready?',
      fr: 'Prêt ?',
      delayMs: 500,
      reply: { keywords: [['ready', 'yes']], sample: { en: 'Ready!', fr: 'Prêt !' } },
    },
    { id: 'm2', player: 'sky', en: 'brb', fr: 'je reviens', delayMs: 1500 },
    {
      id: 'm3',
      player: 'moose',
      en: 'Boss down! gg',
      fr: 'gg',
      delayMs: 3000,
      reply: { keywords: [['gg']], sample: { en: 'gg!', fr: 'Bien joué !' } },
    },
  ],
}
const slang = [{ id: 'gg', short: 'gg', long: 'good game', fr: 'bien joué', pron: 'dji-dji' }]

describe('chat de jeu', () => {
  it('donne les messages dans l’ordre, chacun avec son délai', () => {
    let state = startChat(chat)
    expect(nextChatStep(chat, state)).toMatchObject({
      kind: 'message',
      delayMs: 500,
      message: { id: 'm1' },
    })
    state = deliverMessage(chat, state)
    expect(nextChatStep(chat, state)).toMatchObject({ kind: 'reply', message: { id: 'm1' } })
    expect(state.transcript).toEqual([{ from: 'moose', text: 'Ready?', messageId: 'm1' }])
  })

  it('attend la réponse avant le message suivant', () => {
    const state = deliverMessage(chat, startChat(chat))
    expect(() => deliverMessage(chat, state)).toThrow('aucun message')
  })

  it('une réponse refusée laisse le chat en attente', () => {
    const waiting = deliverMessage(chat, startChat(chat))
    const { state, result } = replyToChat(chat, waiting, ['what'])
    expect(result.ok).toBe(false)
    expect(state).toBe(waiting)
  })

  it('une réponse reconnue s’affiche comme message de l’apprenant, puis le chat reprend', () => {
    let state = deliverMessage(chat, startChat(chat))
    state = replyToChat(chat, state, ['yes I am ready']).state
    expect(state.transcript[state.transcript.length - 1]).toEqual({
      from: 'you',
      text: 'yes I am ready',
      messageId: 'm1',
    })
    expect(nextChatStep(chat, state)).toMatchObject({
      kind: 'message',
      delayMs: 1500,
      message: { id: 'm2' },
    })
    // Un message sans réponse attendue enchaîne directement sur le suivant.
    state = deliverMessage(chat, state)
    expect(nextChatStep(chat, state)).toMatchObject({
      kind: 'message',
      delayMs: 3000,
      message: { id: 'm3' },
    })
  })

  it('accepte le jargon dit en entier', () => {
    let state = startChat(chat)
    state = confirmChatReply(chat, deliverMessage(chat, state))
    state = deliverMessage(chat, deliverMessage(chat, state))
    expect(replyToChat(chat, state, ['good game'], slang).result.ok).toBe(true)
  })

  it('refuse une réponse quand rien n’est attendu', () => {
    expect(() => replyToChat(chat, startChat(chat), ['hello'])).toThrow('aucune réponse')
    expect(() => confirmChatReply(chat, startChat(chat))).toThrow('aucune réponse')
  })
})

/** Joue un scénario jusqu'au bout ; `answer` répond à chaque message qui attend. */
function playThrough(scenario: ChatScenario, answer: (state: ChatState) => ChatState): ChatState {
  let state = startChat(scenario)
  for (let guard = 0; guard < 100 && !isChatFinished(scenario, state); guard++) {
    state =
      nextChatStep(scenario, state).kind === 'message'
        ? deliverMessage(scenario, state)
        : answer(state)
  }
  return state
}

describe('scénario Diablo 4, de bout en bout', () => {
  const theme = getTheme('diablo4-coop', {})!
  const scenario = theme.chats![0]!
  const replies = scenario.messages.filter((m) => m.reply).length

  it('au micro, en disant les réponses modèles', () => {
    const refused: string[] = []
    const state = playThrough(scenario, (s) => {
      const step = nextChatStep(scenario, s)
      if (step.kind !== 'reply') throw new Error('réponse attendue')
      const { state: next, result } = replyToChat(scenario, s, [step.reply.sample.en], theme.slang)
      // Une réponse refusée passe par « Je l'ai dit » pour que le parcours aille au bout.
      if (result.ok) return next
      refused.push(step.reply.sample.en)
      return confirmChatReply(scenario, s)
    })
    expect(refused).toEqual([])
    expect(isChatFinished(scenario, state)).toBe(true)
    expect(state.transcript).toHaveLength(scenario.messages.length + replies)
  })

  it('avec « Je l’ai dit »', () => {
    const state = playThrough(scenario, (s) => confirmChatReply(scenario, s))
    expect(isChatFinished(scenario, state)).toBe(true)
    expect(state.transcript.filter((line) => line.selfAssessed)).toHaveLength(replies)
  })
})
