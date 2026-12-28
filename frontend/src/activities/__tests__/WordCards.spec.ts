import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FakeRecognition } from '@/services/voice/__tests__/fakes'
import { DICTIONARY_ID } from '@/core/dictionary'
import type { DeckWord } from '@/core/sentence'
import { openTrackCount } from '@/services/voice/recorder'

import WordCards from '../WordCards.vue'
import {
  buttons,
  mountActivity,
  recorded,
  THEME,
  withoutRecognition,
  withRecognition,
  withServerRecognition,
  type ServerVoice,
} from './helpers'

vi.mock('@/components/ui/confetti', () => ({ celebrate: vi.fn() }))
vi.mock('@/components/ui/sounds', () => ({
  useSounds: () => ({ play: vi.fn() }),
  playSound: vi.fn(),
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const words = THEME.words.slice(2, 4) // ready, key

describe('WordCards avec le micro', () => {
  beforeEach(withRecognition)

  it('un mot dit au micro produit word_said, puis la dernière carte termine', async () => {
    const { wrapper, record } = mountActivity(WordCards, { theme: THEME, words })
    expect(wrapper.text()).toContain('ready')
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final('ready')
    await flushPromises()
    expect(recorded(record)).toEqual([
      ['word_said', { themeId: 'test-theme', wordId: 'ready', ok: true }],
    ])

    await buttons(wrapper, 'Mot suivant')[0]!.trigger('click')
    expect(wrapper.text()).toContain('key')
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
    expect(feminine.wrapper.get('.card-fr').text()).toBe('prête')
    const neutral = mountActivity(WordCards, { theme: THEME, words }, { genre: 'neutre' })
    expect(neutral.wrapper.get('.card-fr').text()).toBe('prêt·e')
  })
})

describe('WordCards : micro direct, sans étape intermédiaire', () => {
  beforeEach(withRecognition)

  it('le micro est là dès la carte, sous « La phrase » et « Lentement », sans bouton « À toi »', () => {
    const { wrapper } = mountActivity(WordCards, { theme: THEME, words })
    expect(buttons(wrapper, 'À toi')).toHaveLength(0)
    expect(wrapper.find('.mic').exists()).toBe(true)
    expect(wrapper.get('.mic-state').text()).toBe('Maintiens pour parler')
    expect(wrapper.findAll('.mic-zone .speak')).toHaveLength(2)
  })

  it('au mot suivant, le micro est le même bouton, remis au départ', async () => {
    const { wrapper } = mountActivity(WordCards, { theme: THEME, words })
    const before = wrapper.get('.mic').element
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final('ready')
    await flushPromises()
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('ok')
    await buttons(wrapper, 'Mot suivant')[0]!.trigger('click')
    expect(wrapper.get('.mic').element).toBe(before)
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('idle')
    expect(wrapper.find('.next').exists()).toBe(false)
  })
})

describe('WordCards : reconnaissance par le serveur (iPhone)', () => {
  let server: ServerVoice

  beforeEach(() => {
    server = withServerRecognition()
  })

  async function say(wrapper: ReturnType<typeof mountActivity>['wrapper'], text: string) {
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    server.respond([text])
    await flushPromises()
  }

  it('cinq mots de suite n’ouvrent le micro qu’une fois ; quitter l’activité le coupe', async () => {
    const five = THEME.words.slice(0, 5)
    const { wrapper } = mountActivity(WordCards, { theme: THEME, words: five })
    for (const [n, word] of five.entries()) {
      expect(wrapper.get('.card-en').text()).toBe(word.en)
      await say(wrapper, word.en)
      expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('ok')
      await buttons(wrapper, n === five.length - 1 ? 'Terminer' : 'Mot suivant')[0]!.trigger(
        'click',
      )
    }
    expect(wrapper.emitted('done')?.[0]).toEqual([{ summary: '5 mots dits' }])
    expect(server.getUserMedia).toHaveBeenCalledTimes(1)
    expect(openTrackCount()).toBe(1)

    wrapper.unmount()
    await flushPromises()
    expect(openTrackCount()).toBe(0)
  })
})

describe('WordCards : la phrase d’exemple au lieu du mot', () => {
  let server: ServerVoice

  beforeEach(() => {
    server = withServerRecognition()
  })

  const card = (en: string, example: string, changes: Partial<DeckWord> = {}): DeckWord => ({
    id: `dico-${en}`,
    kind: 'word',
    en,
    fr: `${en} en français`,
    pron: `pron-${en}`,
    example: { en: example, fr: `Traduction de ${en}` },
    ...changes,
  })
  const LIP = card('lip', 'My lips are dry.', { form: 'lips', homophones: ['lipps'] })
  const DELAY = card('delay', 'There is a delay.')

  function open(cards: DeckWord[], props: Record<string, unknown> = {}) {
    const theme = { ...THEME, id: DICTIONARY_ID }
    return mountActivity(WordCards, { theme, words: cards, ...props })
  }

  async function answer(wrapper: ReturnType<typeof open>['wrapper'], text: string) {
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    server.respond([text])
    await flushPromises()
  }

  it('montre d’un coup le mot, la phrase et leurs traductions, le mot mis en valeur', () => {
    const { wrapper } = open([LIP])
    expect(wrapper.get('.card-en').text()).toBe('lip')
    expect(wrapper.get('.card').text()).toContain('pron-lip')
    expect(wrapper.get('.card-fr').text()).toBe('lip en français')
    expect(wrapper.get('.sentence-en').text()).toBe('My lips are dry.')
    expect(wrapper.get('.sentence-en mark').text()).toBe('lips')
    expect(wrapper.get('.sentence-fr').text()).toBe('Traduction de lip')
  })

  it('fait écouter le mot et la phrase, à vitesse normale et lente', () => {
    const { wrapper } = open([LIP])
    const labels = (selector: string) =>
      wrapper.findAll(selector).map((b) => b.attributes('aria-label') ?? b.text())
    expect(labels('.word-audio .speak')).toEqual(['Écouter le mot', 'Écouter le mot lentement'])
    expect(labels('.mic-zone .speak')).toEqual(['La phrase', 'Lentement'])
  })

  it('la phrase dite enregistre le mot, avec l’événement d’avant', async () => {
    const { wrapper, record } = open([LIP])
    await answer(wrapper, 'My lips are dry.')
    expect(wrapper.get('.mic-state').text()).toBe('Parfait !')
    expect(recorded(record)).toEqual([
      ['word_said', { themeId: DICTIONARY_ID, wordId: 'dico-lip', ok: true }],
    ])
  })

  it('un autre mot à la place : phrase refusée, et le message dit lequel', async () => {
    const { wrapper, record } = open([DELAY], { reviewIds: new Set(['dico-delay']) })
    await answer(wrapper, 'There is a dealing.')
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('retry')
    expect(wrapper.get('.mic-help').text()).toBe(
      "J'ai entendu «\u00a0dealing\u00a0» à la place de «\u00a0delay\u00a0». Réessaie.",
    )
    expect(wrapper.get('.mic-heard mark').text()).toBe('dealing.')
    // « Moi » rejoint les boutons d'écoute de la phrase, qui remplacent « Modèle »
    expect(wrapper.findAll('.compare button').map((b) => b.text())).toEqual([
      'La phrase',
      'Lentement',
      'Moi',
    ])
    expect(record).not.toHaveBeenCalled()

    await answer(wrapper, 'There is a delay.')
    expect(recorded(record)).toEqual([
      ['word_reviewed', { themeId: DICTIONARY_ID, wordId: 'dico-delay', ok: false }],
    ])
  })

  it('le mot oublié : le message le nomme, et ne reste pas à la tentative suivante', async () => {
    const { wrapper } = open([DELAY])
    await answer(wrapper, 'There is a.')
    expect(wrapper.get('.mic-help').text()).toBe(
      "Je n'ai pas entendu «\u00a0delay\u00a0». Réessaie.",
    )
    await answer(wrapper, 'There is a delay.')
    expect(wrapper.get('.mic-help').text()).toBe('Bien dit.')
  })

  it('une expression qui est déjà une phrase se dit seule, sans le reste de l’exemple', async () => {
    const { wrapper, record } = open([card('I need a potion', 'Help! I need a potion!')])
    expect(wrapper.find('.sentence').exists()).toBe(false)
    expect(wrapper.find('.word-audio').exists()).toBe(false)
    await answer(wrapper, 'I need a potion.')
    expect(recorded(record).map(([type]) => type)).toEqual(['word_said'])
  })

  it('le mot seul ne suffit pas, mais ne compte pas comme un échec', async () => {
    const { wrapper, record } = open([DELAY], { reviewIds: new Set(['dico-delay']) })
    for (const said of ['Delay.', 'delay', 'A delay.']) {
      await answer(wrapper, said)
      expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('alone')
      expect(wrapper.get('.mic-help').text()).toBe(
        'Oui pour «\u00a0delay\u00a0»\u00a0! Maintenant, dis toute la phrase.',
      )
    }
    expect(record).not.toHaveBeenCalled()
    // Trois essais, et toujours pas de repli : aucun n'est un échec
    expect(wrapper.find('.said').exists()).toBe(false)

    await answer(wrapper, 'There is a delay.')
    expect(recorded(record)).toEqual([
      ['word_reviewed', { themeId: DICTIONARY_ID, wordId: 'dico-delay', ok: true }],
    ])
  })

  it('les mots manquants séparés sont marqués dans la phrase, le mot appris garde sa marque', async () => {
    const CLOSE = card('close call', 'That was a close call. One more second and it was over.')
    const { wrapper } = open([CLOSE])
    await answer(wrapper, 'a close call and over')
    expect(wrapper.get('.mic-help').text()).toContain('une partie de la phrase')
    expect(wrapper.findAll('.sentence-en .missing').map((m) => m.text())).toEqual([
      'That was',
      'One more second',
      'it was',
    ])
    expect(wrapper.get('.sentence-en').text()).toBe(CLOSE.example.en)
    expect(wrapper.get('.sentence-en mark').text()).toBe('close call')
  })
})
