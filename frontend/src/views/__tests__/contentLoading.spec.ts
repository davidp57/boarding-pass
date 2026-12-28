// Écrans ouverts avant que le contenu de leurs thèmes soit là : attente, échec, nouvel essai.
import { flushPromises, RouterLinkStub } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { loadTheme } from '@/content/themes'
import type { SavedSession, SessionStep } from '@/core/session'
import { writeSavedSession } from '@/services/savedSession'
import { useAuthStore } from '@/stores/auth'

import HomeView from '../HomeView.vue'
import PlayView from '../PlayView.vue'
import ProgressView from '../ProgressView.vue'
import SessionView from '../SessionView.vue'
import ThemeView from '../ThemeView.vue'
import { memoryStorage, mountScreen, said, setupGame, TODAY, TRAVEL } from './gameFixture'

const net = vi.hoisted(() => ({ online: false, asked: [] as string[] }))
const reload = vi.hoisted(() => vi.fn())

vi.mock('@/content/themes', async () => {
  const { files } = await import('@/content/__tests__/files')
  const { createCatalog } = await import('@/content/catalog')
  const { summarize } = await import('@/content/summary')
  const build = () =>
    createCatalog([], {
      summaries: files.map(summarize),
      load: async (id) => {
        net.asked.push(id)
        if (!net.online) throw new TypeError('hors ligne')
        return files.find((file) => file.id === id)!
      },
    })
  // Un catalogue neuf par test : rien de chargé au départ
  let catalog = build()
  const names = Object.keys(catalog) as (keyof typeof catalog)[]
  return {
    themes: catalog.themes,
    reset: () => (catalog = build()),
    ...Object.fromEntries(
      names
        .filter((name) => name !== 'themes')
        .map((name) => [
          name,
          (...args: never[]) => (catalog[name] as (...args: never[]) => unknown)(...args),
        ]),
    ),
  }
})
vi.mock('@/services/pwa/chunks', () => ({
  useRetry: (attempt: () => Promise<boolean>) => async () => {
    if (!(await attempt())) reload()
  },
}))
vi.mock('@/services/pwa/register', () => ({
  updateAvailable: { value: false },
  updatePostponed: { value: false },
  updateStalled: { value: false },
  updating: { value: false },
  applyUpdate: vi.fn(),
}))
vi.mock('@/components/ui/confetti', () => ({ celebrate: vi.fn() }))

const route = {
  params: { themeId: TRAVEL, activity: 'words' } as Record<string, string>,
  query: {} as Record<string, string>,
  hash: '',
}
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRoute: () => route,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))

beforeEach(async () => {
  const { reset } = (await import('@/content/themes')) as unknown as { reset: () => void }
  reset()
  net.online = false
  net.asked = []
  reload.mockClear()
  vi.stubGlobal('localStorage', memoryStorage())
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

const aboard = { activeThemes: [TRAVEL, 'kdramas'] }

describe.each([
  ['page d’un thème', ThemeView, 'Quiz d’écoute'],
  ['activité', PlayView, 'La phrase'],
  ['séance', SessionView, 'Embarquer'],
  ['progrès', ProgressView, 'Boîte 1'],
])('%s', (_, screen, landmark) => {
  it('attend, dit l’échec, puis s’ouvre au nouvel essai', async () => {
    const { pinia } = setupGame(aboard, [said(TODAY, 'passport')])
    const wrapper = mountScreen(screen, pinia)
    expect(wrapper.get('.load-state').text()).toBe('Chargement…')
    expect(wrapper.text()).not.toContain(landmark)
    // Un thème en route n'est pas un thème disparu
    expect(wrapper.text()).not.toMatch(/introuvable|n’est plus|n'existe pas/)

    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('n’a pas pu se charger')
    const retry = () => wrapper.findAll('button').find((b) => b.text() === 'Réessayer')!
    await retry().trigger('click')
    await flushPromises()
    expect(reload).toHaveBeenCalledTimes(1)
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)

    net.online = true
    await retry().trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.text()).toContain(landmark)
    wrapper.unmount()
  })
})

describe('accueil', () => {
  it('s’affiche en entier sans charger aucun thème', async () => {
    const { pinia, game } = setupGame(aboard, [said(TODAY, 'passport')])
    const wrapper = mountScreen(HomeView, pinia)
    await flushPromises()
    expect(net.asked).toEqual([])
    expect(wrapper.findAll('.mine a, .mine-link').length).toBeGreaterThanOrEqual(2)
    expect(game.state!.missions.length).toBeGreaterThan(2)
    wrapper.unmount()
  })

  it('séance en pause : proposée une fois tous ses thèmes là, avec toutes ses étapes', async () => {
    const step = (themeId: string, wordId: string): SessionStep => ({
      kind: 'review',
      themeId,
      wordIds: [wordId],
      seconds: 20,
    })
    const { files } = await import('@/content/__tests__/files')
    const first = (id: string) => files.find((f) => f.id === id)!.levels.beginner!.words[0]!.id
    const saved: SavedSession = {
      version: 1,
      day: TODAY,
      plan: {
        themeId: TRAVEL,
        level: 'beginner',
        exhausted: false,
        steps: [step(TRAVEL, first(TRAVEL)), step('kdramas', first('kdramas'))],
        seconds: 40,
      },
      callsign: null,
      silent: false,
      done: [],
      marks: [0],
      spans: [{ from: 0, to: 1 }],
    }
    const { pinia } = setupGame(aboard)
    writeSavedSession(useAuthStore().accountKey!, saved)
    net.online = true
    await loadTheme(TRAVEL)
    const wrapper = mountScreen(HomeView, pinia)
    // Un seul des deux thèmes est là : pas de séance raccourcie
    expect(wrapper.text()).not.toContain('Ta séance est en pause')
    await flushPromises()
    expect(wrapper.text()).toContain('Étape 1 sur 2')
    expect(wrapper.findAllComponents(RouterLinkStub).length).toBeGreaterThan(0)
    wrapper.unmount()
  })

  it('séance en pause : un thème retiré des thèmes à bord ne la retient pas', async () => {
    const { files } = await import('@/content/__tests__/files')
    const wordOf = (id: string) => files.find((f) => f.id === id)!.levels.beginner!.words[0]!.id
    const steps = ['kdramas', TRAVEL].map(
      (themeId): SessionStep => ({
        kind: 'review',
        themeId,
        wordIds: [wordOf(themeId)],
        seconds: 20,
      }),
    )
    const { pinia } = setupGame({ activeThemes: [TRAVEL] })
    writeSavedSession(useAuthStore().accountKey!, {
      version: 1,
      day: TODAY,
      plan: { themeId: 'kdramas', level: 'beginner', exhausted: false, steps, seconds: 40 },
      callsign: null,
      silent: false,
      done: [],
      marks: [0],
      spans: [{ from: 0, to: 1 }],
    })
    net.online = true
    await loadTheme(TRAVEL)
    net.online = false
    const wrapper = mountScreen(HomeView, pinia)
    await flushPromises()
    expect(wrapper.text()).toContain('Étape 1 sur 1')
    wrapper.unmount()
  })
})
