import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getTheme } from '@/content/themes'
import { accorder } from '@/core/state'
import { FakeRecognition } from '@/services/voice/__tests__/fakes'

import { OPTION_COUNT, QUIZ_IDS } from '../constants'
import ListeningQuiz from '../ListeningQuiz.vue'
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

/** Sens de chaque mot du thème, accordé au féminin (genre des tests). */
const meaning = (theme: typeof THEME) =>
  new Map(theme.words.map((w) => [w.id, accorder(w.fr, 'f')]))

describe("ListeningQuiz : quiz d'écoute", () => {
  beforeEach(withRecognition)

  it('propose quatre sens distincts, tous du thème, dont le bon', async () => {
    const theme = getTheme('travel-airport-hotel')!
    const meanings = new Set(meaning(theme).values())
    for (const seed of ['a', 'b', 'c']) {
      const { wrapper } = mountActivity(ListeningQuiz, { theme, count: 5, seed })
      for (let n = 0; n < 5; n++) {
        const options = wrapper.findAll('.option').map((o) => o.text())
        expect(options).toHaveLength(OPTION_COUNT)
        expect(new Set(options).size).toBe(OPTION_COUNT)
        for (const option of options) expect(meanings.has(option)).toBe(true)
        await wrapper.findAll('.option')[0]!.trigger('click')
        await buttons(wrapper, n === 4 ? 'Terminer' : 'Suivant')[0]!.trigger('click')
      }
      wrapper.unmount()
    }
  })

  it('deux mots de même sens ne donnent jamais deux propositions identiques', () => {
    // « hello » et « hi » veulent tous deux dire « bonjour »
    for (const seed of ['1', '2', '3', '4', '5', '6']) {
      const { wrapper } = mountActivity(ListeningQuiz, { theme: THEME, count: 6, seed })
      const options = wrapper.findAll('.option').map((o) => o.text())
      expect(new Set(options).size).toBe(OPTION_COUNT)
      wrapper.unmount()
    }
  })

  it('enregistre chaque réponse, puis la fin après le mot dit au micro', async () => {
    const { wrapper, record } = mountActivity(ListeningQuiz, { theme: THEME, count: 2, seed: 's' })
    const right = meaning(THEME)
    const answer = () => right.get(wrapper.get('[data-word]').attributes('data-word')!)!
    // Bonne réponse à la première question, mauvaise à la seconde
    for (let n = 0; n < 2; n++) {
      const options = wrapper.findAll('.option')
      const target = options.find((o) => (o.text() === answer()) === (n === 0))!
      await target.trigger('click')
      await flushPromises()
      expect(target.attributes('data-state')).toBe(n === 0 ? 'ok' : 'bad')
      await buttons(wrapper, n === 1 ? 'Terminer' : 'Suivant')[0]!.trigger('click')
    }
    // Production orale finale : le mot raté
    const missed = (recorded(record)[1]![1] as { questionId: string }).questionId
    expect(wrapper.text()).toContain('Dis ce mot à voix haute')
    expect(record).toHaveBeenCalledTimes(2)
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final(THEME.words.find((w) => w.id === missed)!.en)
    await flushPromises()

    const events = recorded(record)
    expect(events.map(([type, p]) => [type, (p as { ok?: boolean }).ok])).toEqual([
      ['quiz_answered', true],
      ['quiz_answered', false],
      ['quiz_completed', undefined],
    ])
    expect(events[2]![1]).toEqual({
      themeId: 'test-theme',
      quizId: QUIZ_IDS.listening,
      correct: 1,
      total: 2,
    })
    expect(wrapper.emitted('done')).toHaveLength(1)
  })
})

describe('ListeningQuiz : variante inverse', () => {
  it("fonctionne avec « Je l'ai dit », sans reconnaissance vocale", async () => {
    withoutRecognition()
    const { wrapper, record } = mountActivity(ListeningQuiz, {
      theme: THEME,
      count: 2,
      seed: 'r',
      reverse: true,
    })
    expect(wrapper.find('.option').exists()).toBe(false)
    for (let n = 0; n < 2; n++) {
      const wordId = wrapper.get('[data-word]').attributes('data-word')!
      expect(wrapper.get('.prompt-fr').text()).toBe(meaning(THEME).get(wordId))
      await wrapper.get('.said').trigger('click')
      await flushPromises()
      // La réponse anglaise se révèle
      expect(wrapper.get('.reveal').text()).toContain(THEME.words.find((w) => w.id === wordId)!.en)
      await buttons(wrapper, n === 1 ? 'Terminer' : 'Suivant')[0]!.trigger('click')
      await flushPromises()
    }
    const events = recorded(record)
    expect(events.map(([type]) => type)).toEqual([
      'quiz_answered',
      'quiz_answered',
      'quiz_completed',
    ])
    expect(events.every(([, p]) => (p as { quizId: string }).quizId === QUIZ_IDS.reverse)).toBe(
      true,
    )
    expect(events[2]![1]).toMatchObject({ correct: 2, total: 2 })
    expect(wrapper.emitted('done')).toHaveLength(1)
  })

  it('un double appui sur « Suivant » ne saute pas de question', async () => {
    withoutRecognition()
    const { wrapper, record } = mountActivity(ListeningQuiz, {
      theme: THEME,
      count: 2,
      seed: 'r',
      reverse: true,
    })
    await wrapper.get('.said').trigger('click')
    await flushPromises()
    const next = buttons(wrapper, 'Suivant')[0]!
    await next.trigger('click')
    await next.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('2 sur 2')
    expect(recorded(record).map(([type]) => type)).toEqual(['quiz_answered'])
  })

  it('au micro, une réponse ratée avant la bonne compte comme fausse', async () => {
    withRecognition()
    const { wrapper, record } = mountActivity(ListeningQuiz, {
      theme: THEME,
      count: 1,
      seed: 'r',
      reverse: true,
    })
    const wordId = wrapper.get('[data-word]').attributes('data-word')!
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final('banana')
    await flushPromises()
    expect(record).not.toHaveBeenCalled()
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final(THEME.words.find((w) => w.id === wordId)!.en)
    await flushPromises()
    expect(recorded(record)[0]).toEqual([
      'quiz_answered',
      { themeId: 'test-theme', quizId: QUIZ_IDS.reverse, questionId: wordId, ok: false },
    ])
  })
})
