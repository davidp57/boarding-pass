import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import '@/content/__tests__/loaded'
import { getTheme } from '@/content/themes'
import type { Profile } from '@/services/api'
import { audioUrl, setAudioIndex, themeSpeechKeys } from '@/services/voice/audio'
import { contentAudioUrls } from '@/services/voice/offline'
import { resetVoiceState, setAudioFiles } from '@/services/voice/state'
import { useProfileStore } from '@/stores/profile'
import { baseProfile } from '@/views/__tests__/gameFixture'

import OfflineAudio from '../OfflineAudio.vue'

const TRAVEL = 'travel-airport-hotel'
const PILOT = 'fighter-pilot'
const SIZE = 10_000

const audio = () =>
  new Response(new Uint8Array(SIZE), {
    headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(SIZE) },
  })
const page = () => new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html' } })

/** Le cache `audio`, en mémoire. */
let store: Map<string, Response>
let fetched: { url: string; method: string }[]
/** Réponse du serveur ; un test la remplace pour une panne. */
let serve: (url: string, signal?: AbortSignal | null) => Promise<Response>

beforeEach(async () => {
  store = new Map()
  fetched = []
  serve = async () => audio()
  vi.stubGlobal('caches', {
    open: async (name: string) => {
      if (name !== 'audio') throw new Error(`Cache inattendu : ${name}`)
      return {
        match: async (url: string) => store.get(url)?.clone(),
        put: async (url: string, response: Response) => void store.set(url, response),
        delete: async (url: string) => store.delete(url),
      }
    },
  })
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    fetched.push({ url, method: init.method ?? 'GET' })
    init.signal?.throwIfAborted()
    return serve(url, init.signal)
  })
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  // Un fichier par texte et par accent, nommé d'après son texte
  const files = (accent: string) =>
    new Proxy({} as Record<string, string>, { get: (_, key) => `${accent}/${String(key)}` })
  setAudioIndex({
    voices: { 'en-US': files('us'), 'en-GB': files('gb') },
  })
  setAudioFiles(true)
})
afterEach(() => {
  setAudioIndex(null)
  resetVoiceState()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function setup(profile: Partial<Profile> = {}, themeId = TRAVEL) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const profileStore = useProfileStore()
  profileStore.profile = { ...baseProfile, activeThemes: [themeId], ...profile }
  const wrapper = mount(OfflineAudio, { props: { themeId }, global: { plugins: [pinia] } })
  await flushPromises()
  const tap = async (name: string) => {
    await wrapper
      .findAll('button')
      .find((b) => b.text() === name)!
      .trigger('click')
    await flushPromises()
  }
  return { wrapper, profileStore, tap }
}

const urlsOf = (themeId: string, choice: Partial<Profile> = {}) =>
  contentAudioUrls(getTheme(themeId, choice), choice.voice ?? 'en-US')

describe('OfflineAudio', () => {
  it('annonce la taille, télécharge au second geste, et le dit', async () => {
    const { wrapper, tap } = await setup()
    const urls = urlsOf(TRAVEL)
    expect(fetched).toEqual([])

    await tap('Disponible hors ligne')
    expect(new Set(fetched.map((f) => f.method))).toEqual(new Set(['HEAD']))
    expect(wrapper.text()).toContain(`${urls.length} fichiers`)
    expect(wrapper.text()).toMatch(/1,\d\u00a0Mo/)
    expect(store.size).toBe(0)

    await tap('Télécharger')
    expect([...store.keys()].sort()).toEqual([...urls].sort())
    expect(wrapper.text()).toContain('Audio disponible hors ligne')
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('ne prend que le niveau, la voix et l’indicatif de l’apprenant', async () => {
    const choice = {
      voice: 'en-GB',
      level: 'intermediate',
      callsign: 'blade',
    } as const
    const { tap } = await setup(choice, PILOT)
    await tap('Disponible hors ligne')
    await tap('Télécharger')
    const texts = themeSpeechKeys(getTheme(PILOT, choice, 'intermediate'))
    expect(new Set(store.keys())).toEqual(new Set(texts.map((text) => audioUrl(text, 'en-GB'))))
    const names = [...store.keys()].join('\n')
    expect(names).toContain('Blade')
    expect(names).not.toContain('Ninja')
    expect(names).not.toContain('{callsign}')
  })

  it('annulé, montre ce qui manque vraiment, puis ne reprend que le reste', async () => {
    const urls = urlsOf(TRAVEL)
    const { wrapper, tap } = await setup()
    await tap('Disponible hors ligne')
    let served = 0
    // Dix fichiers arrivent, les suivants n'en finissent pas
    serve = (_url, signal) =>
      ++served <= 10
        ? Promise.resolve(audio())
        : new Promise((_, reject) =>
            signal?.addEventListener('abort', () => reject(signal.reason as Error)),
          )
    await tap('Télécharger')
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).not.toBe('0')
    expect(wrapper.text()).toContain(`10 sur ${urls.length}`)

    await tap('Annuler')
    expect(wrapper.text()).toContain(`Il te manque ${urls.length - 10} fichiers sur ${urls.length}`)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)

    serve = async () => audio()
    fetched = []
    await tap('Disponible hors ligne')
    await tap('Télécharger')
    expect(fetched.filter((f) => f.method === 'GET')).toHaveLength(urls.length - 10)
    expect(wrapper.text()).toContain('Audio disponible hors ligne')
  })

  it('plus de place : le dit, et garde ce qui est arrivé', async () => {
    const { wrapper, tap } = await setup()
    await tap('Disponible hors ligne')
    const put = store.set.bind(store)
    store.set = (url, response) => {
      if (store.size === 10) throw new DOMException('plein', 'QuotaExceededError')
      return put(url, response)
    }
    await tap('Télécharger')
    expect(wrapper.get('[role="alert"]').text()).toContain('plus assez de place')
    expect(wrapper.text()).toContain('Il te manque')
    expect(store.size).toBe(10)
  })

  it('sans réseau, le dit et laisse le bouton', async () => {
    const { wrapper, tap } = await setup()
    serve = () => Promise.reject(new TypeError('Failed to fetch'))
    await tap('Disponible hors ligne')
    expect(wrapper.get('[role="alert"]').text()).toContain('Il faut du réseau')
    expect(wrapper.get('button').text()).toBe('Disponible hors ligne')
  })

  it('la page de l’app, servie à la place d’un fichier absent, ne passe pas pour de l’audio', async () => {
    const urls = urlsOf(TRAVEL)
    for (const url of urls) store.set(url, audio())
    store.set(urls[0]!, page())
    const { wrapper, tap } = await setup()
    expect(wrapper.text()).toContain('Il te manque 1 fichier sur')
    serve = async () => page()
    await tap('Disponible hors ligne')
    expect(wrapper.get('[role="alert"]').text()).toContain('pas abouti')
  })

  it('changer de voix relit le cache ; un thème pas à bord ne montre rien', async () => {
    for (const url of urlsOf(TRAVEL)) store.set(url, audio())
    const { wrapper, profileStore } = await setup()
    expect(wrapper.text()).toContain('Audio disponible hors ligne')
    profileStore.profile = { ...profileStore.profile!, voice: 'en-GB' }
    await flushPromises()
    expect(wrapper.get('button').text()).toBe('Disponible hors ligne')
    profileStore.profile = { ...profileStore.profile!, activeThemes: [] }
    await flushPromises()
    expect(wrapper.find('section').exists()).toBe(false)
  })
})
