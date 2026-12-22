import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FakeRecognition } from '@/services/voice/__tests__/fakes'
import { DICTIONARY_ID } from '@/core/dictionary'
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
    expect(feminine.wrapper.get('.fr').text()).toBe('prête')
    const neutral = mountActivity(WordCards, { theme: THEME, words }, { genre: 'neutre' })
    expect(neutral.wrapper.get('.fr').text()).toBe('prêt·e')
  })
})

describe('WordCards : micro direct, sans étape intermédiaire', () => {
  beforeEach(withRecognition)

  it('le micro est là dès la carte, sous « Écouter » et « Lentement », sans bouton « À toi »', () => {
    const { wrapper } = mountActivity(WordCards, { theme: THEME, words })
    expect(buttons(wrapper, 'À toi')).toHaveLength(0)
    expect(wrapper.find('.mic').exists()).toBe(true)
    expect(wrapper.get('.mic-state').text()).toBe('Maintiens pour parler')
    expect(wrapper.findAll('.replay .speak')).toHaveLength(2)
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

  const say = (wrapper: ReturnType<typeof mountActivity>['wrapper'], text: string) =>
    answer(wrapper, [text])

  async function answer(
    wrapper: ReturnType<typeof mountActivity>['wrapper'],
    ...args: Parameters<ServerVoice['respond']>
  ) {
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    server.respond(...args)
    await flushPromises()
  }

  const requested = () => vi.mocked(fetch).mock.calls.map(([url]) => url)

  it('un mot du dictionnaire est annoncé au serveur, et jugé contre ses voisins', async () => {
    const theme = { ...THEME, id: DICTIONARY_ID }
    const { wrapper, record } = mountActivity(WordCards, { theme, words })
    // Le texte seul passerait : c'est la marge qui refuse
    await answer(wrapper, ['ready'], { margin: -6, heard: 'reddy' })
    expect(requested()).toEqual(['/api/asr?word=ready'])
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('retry')
    expect(wrapper.get('.mic-heard').text()).toContain('reddy')
    expect(record).not.toHaveBeenCalled()

    await answer(wrapper, ['Ready it.'], { margin: 4, heard: 'ready' })
    expect(wrapper.get('.mic-state').text()).toBe('Parfait !')
    expect(record).toHaveBeenCalledOnce()
  })

  it('un mot de thème reste jugé par le comparateur, sans être annoncé', async () => {
    const { wrapper } = mountActivity(WordCards, { theme: THEME, words })
    await say(wrapper, 'ready')
    expect(requested()).toEqual(['/api/asr'])
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('ok')
  })

  it('cinq mots de suite n’ouvrent le micro qu’une fois ; quitter l’activité le coupe', async () => {
    const five = THEME.words.slice(0, 5)
    const { wrapper } = mountActivity(WordCards, { theme: THEME, words: five })
    for (const [n, word] of five.entries()) {
      expect(wrapper.get('.en').text()).toBe(word.en)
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
