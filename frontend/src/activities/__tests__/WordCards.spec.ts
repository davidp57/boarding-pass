import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FakeRecognition } from '@/services/voice/__tests__/fakes'

import WordCards from '../WordCards.vue'
import {
  buttons,
  mountActivity,
  recorded,
  THEME,
  withoutRecognition,
  withRecognition,
} from './helpers'

vi.mock('@/components/ui/confetti', () => ({ celebrate: vi.fn() }))
vi.mock('@/components/ui/sounds', () => ({
  useSounds: () => ({ play: vi.fn() }),
  playSound: vi.fn(),
}))

afterEach(() => vi.unstubAllGlobals())

const words = THEME.words.slice(2, 4) // ready, key

describe('WordCards avec le micro', () => {
  beforeEach(withRecognition)

  it('un mot dit au micro produit word_said, puis la dernière carte termine', async () => {
    const { wrapper, record } = mountActivity(WordCards, { theme: THEME, words })
    expect(wrapper.text()).toContain('ready')
    await buttons(wrapper, 'À toi')[0]!.trigger('click')
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final('ready')
    await flushPromises()
    expect(recorded(record)).toEqual([
      ['word_said', { themeId: 'test-theme', wordId: 'ready', ok: true }],
    ])

    await buttons(wrapper, 'Mot suivant')[0]!.trigger('click')
    expect(wrapper.text()).toContain('key')
    await buttons(wrapper, 'À toi')[0]!.trigger('click')
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final('key')
    await flushPromises()
    await buttons(wrapper, 'Terminer')[0]!.trigger('click')
    expect(wrapper.emitted('done')?.[0]).toEqual([{ summary: '2 mots dits' }])
    expect(wrapper.emitted('progress')).toEqual([
      [1, 2],
      [2, 2],
    ])
  })

  it('un double appui ne saute pas de mot et ne termine qu’une fois', async () => {
    const { wrapper } = mountActivity(WordCards, { theme: THEME, words })
    for (const word of ['ready', 'key']) {
      expect(wrapper.text()).toContain(word)
      await buttons(wrapper, 'À toi')[0]!.trigger('click')
      await wrapper.get('.mic').trigger('click')
      FakeRecognition.last.final(word)
      await flushPromises()
      // Le bouton qui s'efface reçoit encore le second appui
      const next = buttons(wrapper, word === 'key' ? 'Terminer' : 'Mot suivant')[0]!
      await next.trigger('click')
      await next.trigger('click')
    }
    expect(wrapper.emitted('done')).toHaveLength(1)
    expect(wrapper.emitted('progress')).toEqual([
      [1, 2],
      [2, 2],
    ])
  })

  it("un échec n'enregistre rien ; en révision, le mot raté puis dit compte comme raté", async () => {
    const { wrapper, record } = mountActivity(WordCards, { theme: THEME, words, review: true })
    await buttons(wrapper, 'À toi')[0]!.trigger('click')
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final('banana split')
    await flushPromises()
    expect(record).not.toHaveBeenCalled()
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final('ready')
    await flushPromises()
    expect(recorded(record)).toEqual([
      ['word_reviewed', { themeId: 'test-theme', wordId: 'ready', ok: false }],
    ])
  })
})

describe('WordCards sans reconnaissance vocale', () => {
  beforeEach(withoutRecognition)

  it("« Je l'ai dit » produit word_said auto-évalué", async () => {
    const { wrapper, record } = mountActivity(WordCards, { theme: THEME, words })
    await buttons(wrapper, 'À toi')[0]!.trigger('click')
    await wrapper.get('.said').trigger('click')
    await flushPromises()
    expect(recorded(record)).toEqual([
      ['word_said', { themeId: 'test-theme', wordId: 'ready', ok: true, selfAssessed: true }],
    ])
    // Le mot est dit : « Je l'ai dit » laisse sa place au bouton suivant, sans second appui
    expect(wrapper.find('.said').exists()).toBe(false)
    expect(wrapper.get('.next').text()).toBe('Mot suivant')
    expect(record).toHaveBeenCalledTimes(1)
  })

  it('accorde la traduction au genre du profil', () => {
    const feminine = mountActivity(WordCards, { theme: THEME, words }, { genre: 'f' })
    expect(feminine.wrapper.get('.fr').text()).toBe('prête')
    const neutral = mountActivity(WordCards, { theme: THEME, words }, { genre: 'neutre' })
    expect(neutral.wrapper.get('.fr').text()).toBe('prêt·e')
  })
})
