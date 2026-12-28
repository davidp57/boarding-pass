// Le dictionnaire entier, avec son vrai contenu et son vrai index audio.
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { loadDictionary } from '@/content/dictionary'
import { audioUrl, loadVocabularyAudioIndex, setVocabularyAudioIndex } from '@/services/voice/audio'
import { contentAudioUrls } from '@/services/voice/offline'
import { resetVoiceState, setAudioFiles } from '@/services/voice/state'
import { useProfileStore } from '@/stores/profile'
import { baseProfile } from '@/views/__tests__/gameFixture'

import OfflineDictionary from '../OfflineDictionary.vue'

/** Un mot pèse moins que sa phrase : une estimation tirée des mots seuls serait très basse. */
const WORD_SIZE = 5_000
const SENTENCE_SIZE = 11_000

const store = new Map<string, Response>()
let heads = 0

beforeEach(async () => {
  store.clear()
  heads = 0
  await loadVocabularyAudioIndex()
  setAudioFiles(true)
  const words = new Set((await loadDictionary()).map((word) => audioUrl(word.en, 'en-GB')))
  vi.stubGlobal('caches', {
    open: async () => ({
      match: async (url: string) => store.get(url)?.clone(),
      put: async (url: string, response: Response) => void store.set(url, response),
      delete: async (url: string) => store.delete(url),
    }),
  })
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    if (init.method === 'HEAD') heads += 1
    const size = words.has(url) ? WORD_SIZE : SENTENCE_SIZE
    return new Response('mp3', {
      headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(size) },
    })
  })
})
afterEach(() => {
  setVocabularyAudioIndex(null)
  resetVoiceState()
  vi.unstubAllGlobals()
})

it('estime le poids en peu de questions, puis garde chaque mot et chaque phrase', async () => {
  const words = await loadDictionary()
  const pinia = createPinia()
  setActivePinia(pinia)
  useProfileStore().profile = { ...baseProfile, voice: 'en-GB' }
  const wrapper = mount(OfflineDictionary, { props: { words }, global: { plugins: [pinia] } })
  await flushPromises()
  const tap = (name: string) =>
    wrapper
      .findAll('button')
      .find((b) => b.text() === name)!
      .trigger('click')

  await tap('Disponible hors ligne')
  await vi.waitFor(() => expect(wrapper.text()).toContain('à télécharger'))
  expect(heads).toBeLessThanOrEqual(100)
  const megabytes = Number(/environ (\d+(?:,\d)?)\sMo/.exec(wrapper.text())![1]!.replace(',', '.'))
  const exact = (words.length * (WORD_SIZE + SENTENCE_SIZE)) / 1e6
  expect(Math.abs(megabytes / exact - 1)).toBeLessThan(0.1)

  await tap('Télécharger')
  await vi.waitFor(() => expect(wrapper.text()).toContain('Audio disponible hors ligne'))
  const absent = words
    .flatMap((word) => [word.en, word.example.en])
    .filter((text) => !store.has(audioUrl(text, 'en-GB')!))
  expect(absent).toEqual([])
  // Rien d'une autre voix
  expect(store.size).toBe(contentAudioUrls(words, 'en-GB').length)
})
