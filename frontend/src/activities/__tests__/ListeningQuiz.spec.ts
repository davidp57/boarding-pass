import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import '@/content/__tests__/loaded'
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
    const theme = getTheme('travel-airport-hotel', {})!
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
    const word = THEME.words.find((w) => w.id === missed)!
    expect(wrapper.get('.card-en').text()).toBe(word.en)
    expect(wrapper.get('.sentence-en').text()).toBe(word.example.en)
    expect(record).toHaveBeenCalledTimes(2)
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final(word.example.en)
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

  const DROP = {
    ...THEME.words[0]!,
    id: 'drop',
    en: 'to drop',
    fr: 'lâcher',
    form: 'dropped',
    example: { en: 'The boss dropped two rings.', fr: 'Le boss a lâché deux anneaux.' },
  }
  const reverse = (word: typeof DROP) =>
    mountActivity(ListeningQuiz, { theme: THEME, words: [word], seed: 'r', reverse: true })

  it('montre la phrase avec un trou, sans rien donner avant la réponse', async () => {
    withRecognition()
    const { wrapper, record } = reverse(DROP)
    expect(wrapper.get('.prompt-fr').text()).toBe('lâcher')
    expect(wrapper.get('.prompt-sentence').text()).toBe('The boss  two rings.')
    expect(wrapper.text()).not.toMatch(/dropp?|Le boss a lâché/)
    // Rien à écouter non plus
    expect(wrapper.find('.speak').exists()).toBe(false)

    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final('The boss dropped two rings.')
    await flushPromises()
    expect(recorded(record)[0]![1]).toMatchObject({ questionId: 'drop', ok: true })
    expect(wrapper.get('.prompt-sentence').text()).toBe('The boss dropped two rings.')
    expect(wrapper.get('.prompt-sub').text()).toBe('Le boss a lâché deux anneaux.')
  })

  it('la phrase sans le bon mot est refusée', async () => {
    withRecognition()
    const { wrapper, record } = reverse(DROP)
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final('The boss lost two rings.')
    await flushPromises()
    expect(record).not.toHaveBeenCalled()
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('retry')
  })

  it('aucun message ne donne la réponse avant l’heure ; le mot seul n’est pas un échec', async () => {
    withRecognition()
    const { wrapper, record } = reverse(DROP)
    const say = async (text: string) => {
      await wrapper.get('.mic').trigger('click')
      FakeRecognition.last.final(text)
      await flushPromises()
    }
    await say('drop')
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('alone')
    expect(wrapper.get('.mic-help').text()).toBe(
      "C'est le bon mot. Maintenant, dis toute la phrase.",
    )
    expect(wrapper.text()).not.toContain('dropped')

    await say('the boss dropped two rings')
    expect(recorded(record)[0]![1]).toMatchObject({ questionId: 'drop', ok: true })
  })

  it('les refus ne nomment ni le mot à trouver ni les mots manquants', async () => {
    withRecognition()
    const { wrapper } = reverse(DROP)
    for (const text of ['the boss lost two rings', 'the boss two rings', 'the', 'dropped rings']) {
      await wrapper.get('.mic').trigger('click')
      FakeRecognition.last.final(text)
      await flushPromises()
      expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('retry')
      expect(wrapper.get('.mic-help').text()).not.toMatch(/drop/)
      expect(wrapper.find('.missing').exists()).toBe(false)
    }
  })

  it('montre les mots de la phrase que rien ne laisse deviner', () => {
    withRecognition()
    const example = { en: 'Can you give her a ride home?', fr: 'Tu peux la ramener ?' }
    const { wrapper } = reverse({
      ...DROP,
      en: 'to give someone a ride',
      form: 'give her a ride',
      example,
    })
    expect(wrapper.get('.prompt-sentence').text()).toBe('Can you  her  home?')
    expect(wrapper.findAll('.gap')).toHaveLength(2)
  })

  it('le micro repart de zéro, même quand deux mots ont la même phrase', async () => {
    withRecognition()
    const example = { en: 'My room is on the fifth floor.', fr: 'Au cinquième.' }
    const words = ['room', 'floor'].map((en) => ({ ...DROP, id: en, en, form: undefined, example }))
    const { wrapper } = mountActivity(ListeningQuiz, {
      theme: THEME,
      words,
      seed: 'r',
      reverse: true,
    })
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final(example.en)
    await flushPromises()
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('ok')
    await wrapper.get('.next').trigger('click')
    await flushPromises()
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('idle')
  })

  it('une expression qui se dit seule n’a pas de phrase à trou', () => {
    withRecognition()
    const example = { en: 'Help! I need a potion!', fr: 'À l’aide !' }
    const { wrapper } = reverse({ ...DROP, en: 'I need a potion', form: 'x', example })
    expect(wrapper.find('.prompt-sentence').exists()).toBe(false)
    expect(wrapper.text()).toContain('dis-le en anglais')
  })
})

describe('ListeningQuiz : « Je donne ma langue au chat »', () => {
  const GIVE_UP = 'Je donne ma langue au chat'
  const DROP = {
    ...THEME.words[0]!,
    id: 'drop',
    en: 'to drop',
    fr: 'lâcher',
    form: 'dropped',
    example: { en: 'The boss dropped two rings.', fr: 'Le boss a lâché deux anneaux.' },
  }
  const ALONE = { ...DROP, id: 'potion', en: 'I need a potion', form: 'x' }
  const reverse = (...words: (typeof DROP)[]) =>
    mountActivity(ListeningQuiz, { theme: THEME, words, seed: 'r', reverse: true })

  it.each([
    ['avec le micro', withRecognition],
    ['sans reconnaissance vocale', withoutRecognition],
  ])('%s : la réponse s’affiche, la question est perdue, le quiz continue', async (_, voice) => {
    voice()
    const { wrapper, record } = reverse(DROP)
    await buttons(wrapper, GIVE_UP)[0]!.trigger('click')
    await flushPromises()
    expect(wrapper.get('.reveal').text()).toContain('to drop')
    expect(wrapper.text()).toContain('The boss dropped two rings.')
    expect(wrapper.text()).toContain('Le boss a lâché deux anneaux.')
    expect(buttons(wrapper, GIVE_UP)).toHaveLength(0)
    expect(document.activeElement).toBe(wrapper.get('.prompt').element)

    await buttons(wrapper, 'Terminer')[0]!.trigger('click')
    await flushPromises()
    expect(recorded(record)).toEqual([
      [
        'quiz_answered',
        {
          themeId: 'test-theme',
          quizId: QUIZ_IDS.reverse,
          questionId: 'drop',
          ok: false,
          givenUp: true,
        },
      ],
      ['quiz_completed', { themeId: 'test-theme', quizId: QUIZ_IDS.reverse, correct: 0, total: 1 }],
    ])
    expect(wrapper.emitted('done')![0]![0]).toMatchObject({ missed: ['drop'] })
  })

  it('une expression qui se dit seule montre aussi son exemple', async () => {
    withRecognition()
    const { wrapper } = reverse({
      ...ALONE,
      example: { en: 'Help! I need a potion!', fr: 'À l’aide !' },
    })
    await buttons(wrapper, GIVE_UP)[0]!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Help! I need a potion!')
    expect(wrapper.text()).toContain('À l’aide !')
  })

  it('l’écoute en cours ne juge plus rien', async () => {
    withRecognition()
    const { wrapper, record } = reverse(DROP)
    await wrapper.get('.mic').trigger('click')
    const listening = FakeRecognition.last
    await buttons(wrapper, GIVE_UP)[0]!.trigger('click')
    listening.final('The boss dropped two rings.')
    await flushPromises()
    expect(record).toHaveBeenCalledTimes(1)
    expect(recorded(record)[0]![1]).toMatchObject({ ok: false, givenUp: true })
  })

  it('l’abandon d’une question ne marque pas la suivante', async () => {
    withoutRecognition()
    const { wrapper, record } = reverse(DROP, { ...DROP, id: 'other' })
    await buttons(wrapper, GIVE_UP)[0]!.trigger('click')
    await buttons(wrapper, 'Suivant')[0]!.trigger('click')
    await wrapper.get('.said').trigger('click')
    await flushPromises()
    expect(recorded(record)[1]![1]).toMatchObject({ ok: true })
    expect(recorded(record)[1]![1]).not.toHaveProperty('givenUp')
  })

  const silence = async (wrapper: ReturnType<typeof reverse>['wrapper']) => {
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.error('no-speech')
    FakeRecognition.last.onend?.({} as never)
    await flushPromises()
  }

  it('deux silences puis « Je l’ai dit » ne comptent pas comme une bonne réponse', async () => {
    withRecognition()
    const { wrapper, record } = reverse(DROP)
    await silence(wrapper)
    await silence(wrapper)
    await wrapper.get('.said').trigger('click')
    await flushPromises()
    expect(recorded(record)[0]![1]).toMatchObject({ questionId: 'drop', ok: false })
  })

  it('un silence n’enlève rien à la phrase dite ensuite au micro', async () => {
    withRecognition()
    const { wrapper, record } = reverse(DROP)
    await silence(wrapper)
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final('The boss dropped two rings.')
    await flushPromises()
    expect(recorded(record)[0]![1]).toMatchObject({ questionId: 'drop', ok: true })
  })

  it('le quiz d’écoute n’a pas ce bouton : une réponse au hasard suffit pour avancer', () => {
    withRecognition()
    const { wrapper } = mountActivity(ListeningQuiz, { theme: THEME, count: 1, seed: 's' })
    expect(buttons(wrapper, GIVE_UP)).toHaveLength(0)
  })
})
