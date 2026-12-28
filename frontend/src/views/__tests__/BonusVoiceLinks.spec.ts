// Les trois activités bonus de voix, vues de l'hôte `/play` et de la page d'un thème :
// lancement par route, masquage de la phrase la plus rapide sans reconnaissance vocale.
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

import { FakeRecognition } from '@/services/voice/__tests__/fakes'
import { resetVoiceState } from '@/services/voice/state'

import PlayView from '../PlayView.vue'
import ThemeView from '../ThemeView.vue'
import { mountScreen, setupGame, TRAVEL } from './gameFixture'

vi.mock('@/components/ui/confetti', () => ({ celebrate: vi.fn() }))
vi.mock('@/components/ui/sounds', () => ({
  useSounds: () => ({ play: vi.fn() }),
  playSound: vi.fn(),
}))

const route = {
  params: { themeId: TRAVEL } as Record<string, string>,
  query: {} as Record<string, string>,
}
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRoute: () => route,
}))

beforeEach(() => {
  resetVoiceState()
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
  route.params.themeId = TRAVEL
})

const links = (wrapper: ReturnType<typeof mountScreen>) =>
  wrapper.findAllComponents(RouterLinkStub).map((l) => String(l.props('to')))

describe('ThemeView : bonus de voix', () => {
  it('lie la phrase la plus rapide, le shadowing et la chaîne du thème', () => {
    const { pinia } = setupGame()
    const found = links(mountScreen(ThemeView, pinia))
    expect(found).toContain(`/play/${TRAVEL}/speed`)
    expect(found).toContain(`/play/${TRAVEL}/shadowing`)
    expect(found).toContain(`/play/${TRAVEL}/chain?chain=seoul-arrival`)
  })

  it('masque la phrase la plus rapide sans reconnaissance vocale', () => {
    vi.stubGlobal('webkitSpeechRecognition', undefined)
    vi.stubGlobal('SpeechRecognition', undefined)
    const { pinia } = setupGame()
    const found = links(mountScreen(ThemeView, pinia))
    expect(found).not.toContain(`/play/${TRAVEL}/speed`)
    expect(found).toContain(`/play/${TRAVEL}/shadowing`)
  })

  it("ne propose pas de chaîne à un thème qui n'en a pas", () => {
    route.params.themeId = 'sport-solo'
    const { pinia } = setupGame()
    expect(links(mountScreen(ThemeView, pinia)).join(' ')).not.toContain('/chain')
  })
})

async function openPlay(path: string, stubs: Record<string, unknown> = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  setupGame()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/play/:themeId/:activity', name: 'play', component: PlayView }],
  })
  await router.push(path)
  route.params = { themeId: TRAVEL, activity: path.split('/')[3]!.split('?')[0]! }
  Object.assign(route, { query: router.currentRoute.value.query })
  const wrapper = mount(PlayView, {
    global: { plugins: [pinia, router], stubs: { RouterLink: true, ...stubs } },
  })
  await flushPromises()
  return wrapper
}

const Stub = (name: string) =>
  defineComponent({
    name,
    props: { chain: { type: Object, default: null } },
    template: `<p class="${name}">{{ chain?.id }}</p>`,
  })

describe('PlayView : bonus de voix', () => {
  it('lance les trois activités', async () => {
    for (const [name, path] of [
      ['SpeedPhrase', `/play/${TRAVEL}/speed`],
      ['ShadowingRound', `/play/${TRAVEL}/shadowing`],
      ['QuestionChain', `/play/${TRAVEL}/chain`],
    ] as const) {
      const wrapper = await openPlay(path, { [name]: Stub(name) })
      expect(wrapper.find(`.${name}`).exists()).toBe(true)
    }
  })

  it('joue la chaîne demandée par ?chain=, ou la première', async () => {
    const wanted = await openPlay(`/play/${TRAVEL}/chain?chain=seoul-arrival`, {
      QuestionChain: Stub('QuestionChain'),
    })
    expect(wanted.get('.QuestionChain').text()).toBe('seoul-arrival')
    const unknown = await openPlay(`/play/${TRAVEL}/chain?chain=nope`, {
      QuestionChain: Stub('QuestionChain'),
    })
    expect(unknown.text()).toContain("Cette chaîne n'existe pas")
  })

  it('masque la phrase la plus rapide sans reconnaissance vocale', async () => {
    vi.stubGlobal('webkitSpeechRecognition', undefined)
    vi.stubGlobal('SpeechRecognition', undefined)
    const wrapper = await openPlay(`/play/${TRAVEL}/speed`, { SpeedPhrase: Stub('SpeedPhrase') })
    expect(wrapper.find('.SpeedPhrase').exists()).toBe(false)
    expect(wrapper.text()).toContain('reconnaissance vocale')
  })
})
