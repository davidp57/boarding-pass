import { flushPromises, RouterLinkStub } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { withoutRecognition } from '@/activities/__tests__/helpers'
import { dictionaryWords, loadDictionary } from '@/content/dictionary'
import { DICTIONARY_ID, type VocabularyWord } from '@/core/dictionary'

import DictionaryView from '../DictionaryView.vue'
import HomeView from '../HomeView.vue'
import ProgressView from '../ProgressView.vue'
import { memoryStorage, mountScreen, said, setupGame, TODAY } from './gameFixture'

vi.mock('@/components/ui/confetti', () => ({ celebrate: vi.fn() }))
vi.mock('@/components/ui/sounds', () => ({
  useSounds: () => ({ play: vi.fn() }),
  playSound: vi.fn(),
}))
vi.mock('vue-router', async (original) => ({
  ...(await original<typeof import('vue-router')>()),
  useRoute: () => ({ hash: '' }),
}))
// Dictionnaire de test : le vrai fichier grandit sans toucher à ces tests
vi.mock('@/content/dictionary', async () => {
  const { shallowRef } = await import('vue')
  return { dictionaryWords: shallowRef(null), loadDictionary: vi.fn() }
})
vi.mock('@/services/voice/audio', async (original) => ({
  ...(await original<typeof import('@/services/voice/audio')>()),
  loadVocabularyAudioIndex: vi.fn().mockResolvedValue(undefined),
}))

function word(id: string, changes: Partial<VocabularyWord> = {}): VocabularyWord {
  return {
    id: `dico-${id}`,
    en: id,
    fr: `${id} en français`,
    phonetic: `pron-${id}`,
    example: { en: `I say ${id}.`, fr: `Je dis ${id}.` },
    source: 'ngsl',
    register: 'standard',
    rank: 1,
    rarity: 1,
    pronunciation: { score: 0.1, pitfalls: [] },
    ...changes,
  }
}
const WORDS = [
  word('house'),
  word('month', { pronunciation: { score: 0.9, pitfalls: ['th'] } }),
  word('quid', { register: 'uk', rank: null, rarity: null }),
  ...Array.from({ length: 12 }, (_, n) => word(`rare${n}`, { rarity: 5 })),
]

beforeEach(() => {
  withoutRecognition()
  vi.stubGlobal('localStorage', memoryStorage())
  dictionaryWords.value = null
  vi.mocked(loadDictionary)
    .mockReset()
    .mockImplementation(async () => (dictionaryWords.value = WORDS))
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

type Wrapper = ReturnType<typeof mountScreen>
const button = (wrapper: Wrapper, text: string) =>
  wrapper.findAll('button').find((b) => b.text().includes(text))!

async function open(events: object[] = []) {
  const { pinia, game } = setupGame({}, events)
  const record = vi.spyOn(game, 'record').mockResolvedValue()
  const wrapper = mountScreen(DictionaryView, pinia)
  await flushPromises()
  return { wrapper, record }
}

describe('DictionaryView', () => {
  it('montre chaque choix avec ses mots et ses révisions dues', async () => {
    const { wrapper } = await open([said(TODAY, 'dico-house', DICTIONARY_ID)])
    const rows = wrapper.findAll('.choices li').map((li) => li.text().replace(/\s+/g, ' '))
    expect(rows).toHaveLength(6)
    expect(rows[0]).toContain('2 mots')
    expect(rows[0]).toContain('1 à revoir')
    expect(rows[4]).toContain('12 mots')
    expect(rows[5]).toContain('Familier')
    expect(rows[5]).toContain('1 mot')
    expect(button(wrapper, 'Tirer').text()).toBe('Tirer 2 mots')
    await button(wrapper, 'Très rares').trigger('click')
    expect(button(wrapper, 'Tirer').text()).toBe('Tirer 10 mots')
  })

  it('le filtre réduit la liste, et un choix vide ne se lance pas', async () => {
    const { wrapper } = await open()
    await wrapper.get('[role="switch"]').trigger('click')
    expect(button(wrapper, 'Tirer').text()).toBe('Tirer 1 mot')
    await button(wrapper, 'Très rares').trigger('click')
    expect(button(wrapper, 'Aucun mot à tirer').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[role="status"]').text()).toContain('Aucun mot ici')
  })

  it('joue un mélange : révision et mot nouveau ont chacun leur événement', async () => {
    const { wrapper, record } = await open([said(TODAY, 'dico-house', DICTIONARY_ID)])
    await button(wrapper, 'Tirer').trigger('click')
    for (const last of [false, true]) {
      const en = wrapper.get('.en').text()
      expect(wrapper.get('.kicker').text()).toContain(en === 'house' ? 'Révision' : 'Mot')
      expect(wrapper.text()).toContain(`pron-${en}`)
      await wrapper.get('.said').trigger('click')
      await flushPromises()
      await button(wrapper, last ? 'Terminer' : 'Mot suivant').trigger('click')
    }
    const payload = { themeId: DICTIONARY_ID, ok: true, selfAssessed: true }
    expect(record).toHaveBeenCalledTimes(2)
    expect(record).toHaveBeenCalledWith('word_reviewed', { ...payload, wordId: 'dico-house' })
    expect(record).toHaveBeenCalledWith('word_said', { ...payload, wordId: 'dico-month' })
    expect(wrapper.text()).toContain('2 mots dits')

    await button(wrapper, 'Choisir d’autres mots').trigger('click')
    expect(wrapper.findAll('.choices li')).toHaveLength(6)
  })

  it('étiquette un mot familier, et propose l’exemple une fois la carte retournée', async () => {
    const { wrapper } = await open()
    await button(wrapper, 'Familier').trigger('click')
    await button(wrapper, 'Tirer').trigger('click')
    expect(wrapper.findAll('.badge').map((b) => b.text())).toEqual(['UK', 'UK'])
    expect(wrapper.findAll('.replay .speak')).toHaveLength(2)
    await wrapper.get('.flip').trigger('click')
    expect(wrapper.get('.fr').text()).toBe('quid en français')
    expect(wrapper.findAll('.replay .speak')).toHaveLength(3)
  })

  it('un chargement raté se réessaie', async () => {
    vi.mocked(loadDictionary).mockRejectedValueOnce(new Error('hors ligne'))
    const { wrapper } = await open()
    expect(wrapper.get('[role="alert"]').text()).toContain('pas pu se charger')
    await button(wrapper, 'Réessayer').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.choices li')).toHaveLength(6)
  })
})

describe('le dictionnaire sur les autres écrans', () => {
  it('accueil : un lien, avec le nombre de mots à revoir, sans charger la liste', () => {
    const { pinia } = setupGame({}, [
      said(TODAY, 'dico-house', DICTIONARY_ID),
      said(TODAY, 'dico-quid', DICTIONARY_ID),
    ])
    const wrapper = mountScreen(HomeView, pinia)
    const section = wrapper.get('[aria-labelledby="h-dictionary"]')
    expect(section.text()).toContain('2 mots à revoir')
    expect(section.findComponent(RouterLinkStub).props('to')).toEqual({ name: 'dictionary' })
    expect(loadDictionary).not.toHaveBeenCalled()
  })

  it('progrès : les mots du dictionnaire ont leur filtre, et leur mot anglais', async () => {
    const { pinia } = setupGame({}, [
      said(TODAY, 'dico-house', DICTIONARY_ID),
      said(TODAY, 'dico-gone-word', DICTIONARY_ID),
      said(TODAY, 'hello'),
    ])
    const wrapper = mountScreen(ProgressView, pinia)
    await flushPromises()
    const shown = () => wrapper.findAll('.leitner .words li').map((li) => li.text())
    expect(shown()).toHaveLength(1)
    await button(wrapper, 'Dictionnaire').trigger('click')
    // « gone-word » a quitté la liste : son identifiant le dit encore
    expect(shown().join()).toContain('house')
    expect(shown().join()).toContain('gone word')
    expect(shown()).toHaveLength(2)
  })

  it('progrès : sans mot du dictionnaire, la liste ne se charge pas', () => {
    const { pinia } = setupGame({}, [said(TODAY, 'hello')])
    mountScreen(ProgressView, pinia)
    expect(loadDictionary).not.toHaveBeenCalled()
  })
})
