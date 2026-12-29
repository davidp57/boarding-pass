import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

import '@/content/__tests__/loaded'
import type { GameEvent } from '@/core/events'
import type { Account, Profile } from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import { useGameStore } from '@/stores/game'
import { useProfileStore } from '@/stores/profile'

import PlayView from '../PlayView.vue'

vi.mock('@/components/ui/confetti', () => ({ celebrate: vi.fn() }))
vi.mock('@/components/ui/sounds', () => ({
  useSounds: () => ({ play: vi.fn() }),
  playSound: vi.fn(),
}))

// L'activité elle-même n'est pas jouée ici : un double émet `done` sur demande
const FakeWords = defineComponent({
  name: 'WordCards',
  emits: ['done', 'progress'],
  template: '<button class="finish" @click="$emit(\'done\', { summary: \'1 mot dit\' })" />',
})

const profile = {
  displayName: 'you',
  timezone: 'Europe/Paris',
  genre: 'f',
  activeThemes: ['travel-airport-hotel'],
  rewards: [],
} as unknown as Profile

function event(id: string, ts: Date, wordId: string): GameEvent {
  return {
    id,
    ts: ts.toISOString(),
    type: 'word_said',
    payload: { themeId: 'travel-airport-hotel', wordId, ok: true },
  }
}

describe('PlayView', () => {
  it("n'attribue pas à l'activité l'XP d'un journal chargé après l'ouverture de l'écran", async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    useAuthStore().account = { id: 1, username: 'you', role: 'learner' } as Account
    useProfileStore().profile = profile
    const game = useGameStore()
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/play/:themeId/:activity', name: 'play', component: PlayView }],
    })
    await router.push('/play/travel-airport-hotel/words')
    const wrapper = mount(PlayView, {
      global: {
        plugins: [pinia, router],
        stubs: { WordCards: FakeWords, RouterLink: true },
      },
    })

    // Le journal arrive après le montage : deux mots dits avant, un pendant l'activité
    const before = new Date(Date.now() - 60_000)
    game.events = [
      event('a', before, 'hello'),
      event('b', before, 'please'),
      event('c', new Date(Date.now() + 1000), 'room'),
    ]
    await wrapper.get('.finish').trigger('click')
    await flushPromises()
    expect(wrapper.get('.gain').text()).toContain('+3 XP')
  })

  it('mots : les jamais dits d’abord, sans bouger pendant la manche ; `review` : ceux à revoir', async () => {
    const open = async (path: string) => {
      const pinia = createPinia()
      setActivePinia(pinia)
      useAuthStore().account = { id: 1, username: 'you', role: 'learner' } as Account
      useProfileStore().profile = profile
      const game = useGameStore()
      const old = new Date(Date.now() - 10 * 86_400_000)
      game.events = [event('a', old, 'hello')]
      const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: '/play/:themeId/:activity', name: 'play', component: PlayView }],
      })
      await router.push(path)
      const wrapper = mount(PlayView, {
        global: { plugins: [pinia, router], stubs: { RouterLink: true, WordCards: true } },
      })
      const ids = () =>
        (wrapper.getComponent({ name: 'WordCards' }).props('words') as { id: string }[]).map(
          (w) => w.id,
        )
      return { game, ids }
    }

    const fresh = await open('/play/travel-airport-hotel/words')
    const before = fresh.ids()
    expect(before).toHaveLength(5)
    expect(before).not.toContain('hello')
    fresh.game.events = [...fresh.game.events, event('b', new Date(), before[0]!)]
    await flushPromises()
    expect(fresh.ids()).toEqual(before)

    const review = await open('/play/travel-airport-hotel/words?review=1')
    expect(review.ids()).toEqual(['hello'])
  })

  it.each([
    ['/play/kdramas/couch', "Ce thème n'a pas de mission canapé."],
    ['/play/travel-airport-hotel/chat', "Ce chat n'existe pas dans le thème."],
    [
      '/play/diablo4-coop/quest?dialogue=couch-coop-boss',
      "Cette quête n'existe pas dans le thème.",
    ],
  ])('refuse %s quand le thème n’a pas ce contenu', async (path, message) => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/play/:themeId/:activity', name: 'play', component: PlayView }],
    })
    await router.push(path)
    const wrapper = mount(PlayView, {
      global: { plugins: [pinia, router], stubs: { RouterLink: true } },
    })
    expect(wrapper.text()).toContain(message)
  })

  it.each([
    ['/play/diablo4-coop/couch', 'CouchMission'],
    ['/play/diablo4-coop/chat', 'GameChat'],
    ['/play/diablo4-coop/quest', 'RpgQuest'],
  ])('lance %s', async (path, name) => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/play/:themeId/:activity', name: 'play', component: PlayView }],
    })
    await router.push(path)
    const wrapper = mount(PlayView, {
      global: { plugins: [pinia, router], stubs: { RouterLink: true, [name]: true } },
    })
    expect(wrapper.findComponent({ name }).exists()).toBe(true)
  })

  /** Écran `/play` dont le quiz est un double, qui finit sur demande avec ce résultat. */
  async function openQuiz(result: Record<string, unknown>) {
    const pinia = createPinia()
    setActivePinia(pinia)
    useAuthStore().account = { id: 1, username: 'you', role: 'learner' } as Account
    useProfileStore().profile = profile
    useGameStore().events = []
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/play/:themeId/:activity', name: 'play', component: PlayView },
        { path: '/themes/:themeId', name: 'theme', component: { template: '<i />' } },
        { path: '/', name: 'home', component: { template: '<i />' } },
      ],
    })
    await router.push('/play/travel-airport-hotel/quiz-reverse')
    const FakeQuiz = defineComponent({
      name: 'ListeningQuiz',
      emits: ['done', 'progress'],
      setup: () => ({ result }),
      template: '<button class="finish" @click="$emit(\'done\', result)" />',
    })
    const wrapper = mount(PlayView, {
      global: { plugins: [pinia, router], stubs: { ListeningQuiz: FakeQuiz, WordCards: true } },
    })
    await wrapper.get('.finish').trigger('click')
    await flushPromises()
    return wrapper
  }

  it('« Revoir les mots ratés » ouvre l’activité Mots avec ces mots-là', async () => {
    const wrapper = await openQuiz({ summary: 'x', missed: ['please', 'room'] })
    const link = wrapper.findAll('a').find((a) => a.text() === 'Revoir les mots ratés')!
    await link.trigger('click')
    await flushPromises()
    const cards = wrapper.getComponent({ name: 'WordCards' })
    const ids = (cards.props('words') as { id: string }[]).map((w) => w.id)
    expect([...ids].sort()).toEqual(['please', 'room'])
    expect(cards.props('review')).toBe(false)
  })

  it('sans mot raté, rien à revoir', async () => {
    const wrapper = await openQuiz({ summary: 'x', missed: [] })
    expect(wrapper.text()).not.toContain('Revoir')
    expect(wrapper.text()).toContain('Bien joué !')
  })

  it('une activité qui reste à faire ne félicite pas', async () => {
    const wrapper = await openQuiz({ summary: 'x', unfinished: 'Ce dialogue reste à faire.' })
    expect(wrapper.text()).toContain('À retenter')
    expect(wrapper.text()).toContain('Ce dialogue reste à faire.')
    expect(wrapper.text()).not.toMatch(/Bien joué|déjà gagnée|XP/)
  })
})
