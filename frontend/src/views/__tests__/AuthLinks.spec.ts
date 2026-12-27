// Liens d'invitation et de réinitialisation : vérifiés à l'ouverture, avant le formulaire.
import { flushPromises, RouterLinkStub } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useAuthStore } from '@/stores/auth'

import RegisterView from '../auth/RegisterView.vue'
import ResetView from '../auth/ResetView.vue'
import { mountScreen, setupGame } from './gameFixture'

const replace = vi.fn()
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRoute: () => ({ params: { token: 'abc' }, query: {} }),
  useRouter: () => ({ push: vi.fn(), replace }),
}))

/** Réponse du serveur à la vérification du lien ; `null` : pas de réseau. */
function server(status: number | null) {
  const fetchMock = vi.fn(async () => {
    if (status === null) throw new TypeError('Failed to fetch')
    return new Response(status === 204 ? null : JSON.stringify({ detail: 'non' }), { status })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function open(view: typeof RegisterView | typeof ResetView, signedIn = false) {
  const { pinia } = setupGame()
  const auth = useAuthStore()
  if (signedIn) auth.status = 'authenticated'
  else auth.account = null
  const wrapper = mountScreen(view, pinia)
  await flushPromises()
  return { wrapper, auth }
}

beforeEach(() => replace.mockClear())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe.each([
  ['inscription', RegisterView],
  ['réinitialisation', ResetView],
] as const)('%s', (_name, view) => {
  it('lien mort : un message, aucun formulaire', async () => {
    server(404)
    const { wrapper } = await open(view)
    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.find('h1').exists()).toBe(true)
  })

  it.each([204, 500, null])('réponse %s : le formulaire, un seul mot de passe', async (status) => {
    server(status)
    const { wrapper } = await open(view)
    expect(wrapper.findAll('input[type="password"]')).toHaveLength(1)
  })
})

describe('inscription avec une session ouverte', () => {
  it('prévient, puis montre le formulaire sur demande', async () => {
    server(204)
    const { wrapper } = await open(RegisterView, true)
    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.text()).toContain('en tant que you')
    expect(wrapper.getComponent(RouterLinkStub).props('to')).toEqual({ name: 'home' })
    await wrapper.get('button').trigger('click')
    expect(wrapper.find('form').exists()).toBe(true)
  })
})
