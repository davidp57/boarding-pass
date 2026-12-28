import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import '@/content/__tests__/loaded'
import { getTheme } from '@/content/themes'
import { FakeRecognition } from '@/services/voice/__tests__/fakes'

import {
  buttons,
  mountActivity,
  recorded,
  withoutRecognition,
  withRecognition,
} from '../../__tests__/helpers'
import GameChat from '../GameChat.vue'

vi.mock('@/components/ui/confetti', () => ({ celebrate: vi.fn() }))
vi.mock('@/components/ui/sounds', () => ({
  useSounds: () => ({ play: vi.fn() }),
  playSound: vi.fn(),
}))

// Sans synthèse vocale (jsdom), le chat laisse le temps de lire : on avance l'horloge.
beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const tick = () => vi.advanceTimersByTimeAsync(10_000)
const THEME = getTheme('diablo4-coop', {})!
const CHAT = THEME.chats!.find((c) => c.id === 'dungeon-run')!
const REPLIES = CHAT.messages.filter((m) => m.reply)

async function start() {
  const mounted = mountActivity(GameChat, { theme: THEME, chat: CHAT })
  await buttons(mounted.wrapper, 'Rejoindre le groupe')[0]!.trigger('click')
  return mounted
}

describe('GameChat', () => {
  it('montre le jargon avec sa forme longue avant de rejoindre le groupe', () => {
    withoutRecognition()
    const { wrapper } = mountActivity(GameChat, { theme: THEME, chat: CHAT })
    const terms = wrapper.findAll('.term').map((t) => t.text())
    expect(terms[0]).toContain('gg')
    expect(terms[0]).toContain('good game')
    expect(terms).toHaveLength(THEME.slang!.length)
  })

  it('se joue de bout en bout au micro, chaque réponse reconnue devient un message', async () => {
    withRecognition()
    const { wrapper, record } = await start()
    const said: string[] = []
    for (let guard = 0; guard < 60 && !wrapper.emitted('done'); guard++) {
      await tick()
      const mic = wrapper.find('.mic')
      if (
        mic.exists() &&
        wrapper.find('.reply').exists() &&
        !said.includes(wrapper.get('.sample').text())
      ) {
        const sample = wrapper.get('.sample').text()
        said.push(sample)
        await mic.trigger('click')
        // Le jargon s'accepte dit en entier : la reconnaissance rend rarement « gg »
        FakeRecognition.last.final(sample.replace(/\bgg\b/i, 'good game'))
        await flushPromises()
      }
    }
    expect(said).toHaveLength(REPLIES.length)
    expect(recorded(record)).toEqual([
      ['chat_completed', { themeId: 'diablo4-coop', chatId: 'dungeon-run' }],
    ])
    const mine = wrapper.findAll('.mine').map((l) => l.text())
    expect(mine).toHaveLength(REPLIES.length)
    expect(mine[0]).toContain("Yes, I'm ready! Let's go!")
    expect(mine[mine.length - 2]).toContain('good game! Nice loot!')
    // Le jargon des coéquipiers est souligné, avec sa forme longue
    expect(wrapper.find('abbr[title="be right back"]').text()).toBe('brb')
    expect(wrapper.emitted('done')?.[0]).toEqual([
      { summary: 'Chat « Le chat du groupe » terminé' },
    ])
  })

  it('accepte une réponse libre qui contient les mots-clés, et attend sur une réponse hors sujet', async () => {
    withRecognition()
    const { wrapper } = await start()
    await tick()
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final('banana')
    await flushPromises()
    expect(wrapper.find('.mine').exists()).toBe(false)
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('retry')
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final('yeah sure')
    await flushPromises()
    expect(wrapper.get('.mine').text()).toContain('yeah sure')
    // Deux échecs sur un même message font apparaître le repli ; ici un seul
    expect(wrapper.emitted('progress')?.slice(-1)[0]).toEqual([2, REPLIES.length])
  })

  it("se joue de bout en bout avec « Je l'ai dit » : la réponse modèle s'affiche", async () => {
    withoutRecognition()
    const { wrapper, record } = await start()
    for (let guard = 0; guard < 60 && !wrapper.emitted('done'); guard++) {
      await tick()
      const said = wrapper.find('.said')
      if (said.exists()) await said.trigger('click')
    }
    expect(recorded(record)).toEqual([
      ['chat_completed', { themeId: 'diablo4-coop', chatId: 'dungeon-run', selfAssessed: true }],
    ])
    expect(wrapper.findAll('.mine').map((l) => l.text().replace(/^Toi\s*/, ''))).toEqual(
      REPLIES.map((m) => m.reply!.sample.en),
    )
  })
})
