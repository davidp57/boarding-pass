import { mount } from '@vue/test-utils'
import { createApp, defineComponent, h, nextTick, type App } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError, authApi, NetworkError } from '@/services/api'
import {
  installErrorReporting,
  MAX_REPORT_BYTES,
  MAX_REPORTS,
  reportError,
  resetClientErrors,
  scrub,
} from '@/services/clientErrors'
import { recoverLostScreens } from '@/services/pwa/chunks'

const TOKEN = 'Zm9vYmFyLWJhel9xdXV4LTEyMzQ1Njc4OTAxMjM0NTY3'

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  resetClientErrors()
  fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const bodies = () =>
  fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body) as Record<string, string>)

function makeRouter() {
  const component = { render: () => null }
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component },
      { path: '/invitation/:token', name: 'register', component },
    ],
  })
}

describe('erreurs du front', () => {
  it('un morceau introuvable après une mise à jour du serveur ne part pas, le reste si', () => {
    const router = makeRouter()
    recoverLostScreens(
      router,
      () => undefined,
      () => undefined,
    )
    const lost = new TypeError('Failed to fetch dynamically imported module: /assets/x.js')
    window.dispatchEvent(Object.assign(new Event('vite:preloadError'), { payload: lost }))
    reportError(lost, 'home')
    expect(bodies()).toEqual([])
    // Même message, sans l'annonce de Vite : une vraie erreur
    reportError(new TypeError(lost.message), 'home')
    expect(bodies()).toHaveLength(1)
  })

  it("une erreur levée dans un composant part une seule fois, sans l'adresse de la page", async () => {
    const router = makeRouter()
    await router.push(`/invitation/${TOKEN}`)
    const Broken = defineComponent({
      data: () => ({ broken: false }),
      render(): ReturnType<typeof h> {
        if (this.broken) throw new TypeError('x is undefined')
        return h('p')
      },
    })
    const wrapper = mount(Broken, {
      global: { plugins: [router, { install: (app: App) => installErrorReporting(app, router) }] },
    })
    wrapper.vm.broken = true
    await nextTick()
    wrapper.vm.$forceUpdate()
    await nextTick()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/client-errors')
    const [body] = bodies()
    expect(body).toMatchObject({ message: 'TypeError: x is undefined', route: 'register' })
    expect(body!.version).toBeTruthy()
    expect(body!.commit).toBeTruthy()
    expect(JSON.stringify(body)).not.toContain(TOKEN)
    // Vue n'écrit plus l'erreur : elle reste lisible dans la console
    expect(console.error).toHaveBeenCalled()
  })

  it('écoute aussi le navigateur et les promesses', () => {
    installErrorReporting(createApp({}), makeRouter())
    window.dispatchEvent(new ErrorEvent('error', { message: 'a', error: new Error('a') }))
    window.dispatchEvent(new ErrorEvent('error', { message: 'sans objet' }))
    window.dispatchEvent(new ErrorEvent('error', { message: 'Script error.' }))
    window.dispatchEvent(new ErrorEvent('error', { message: 'ResizeObserver loop limit' }))
    window.dispatchEvent(
      Object.assign(new Event('unhandledrejection'), { reason: new Error('promesse') }),
    )
    expect(bodies().map((b) => b.message)).toEqual([
      'Error: a',
      'Error: sans objet',
      'Error: promesse',
    ])
  })

  it('cinq envois au plus par ouverture', () => {
    for (let i = 0; i < 20; i += 1) reportError(new Error(`erreur ${i}`), 'home')
    expect(fetchMock).toHaveBeenCalledTimes(MAX_REPORTS)
  })

  it('le réseau coupé ne part pas, et un échec de l’envoi reste muet', async () => {
    reportError(new NetworkError(new TypeError('Failed to fetch')), 'home')
    expect(fetchMock).not.toHaveBeenCalled()
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    reportError(new Error('hors ligne'), 'home')
    await new Promise((resolve) => setTimeout(resolve))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('une valeur quelconque ne part pas : seule sa nature est dite', () => {
    reportError('texte reconnu au micro', 'home')
    reportError({ field: 'mot de passe' }, 'home')
    expect(bodies().map((b) => b.message)).toEqual([
      "Valeur levée qui n'est pas une erreur (string)",
      "Valeur levée qui n'est pas une erreur (object)",
    ])
  })

  it('une longue pile accentuée tient dans la limite du serveur', () => {
    const error = new Error('é\n'.repeat(3000))
    error.stack = 'at é漢 "\\\n'.repeat(3000)
    reportError(error, 'home')
    const { body } = fetchMock.mock.calls[0]![1]
    expect(new TextEncoder().encode(body).length).toBeLessThanOrEqual(MAX_REPORT_BYTES)
  })

  it('un emoji coupé en deux ne reste pas dans le message ni dans la pile', () => {
    for (const shift of ['', 'x']) {
      const error = new Error(shift + '✈️🛫'.repeat(300))
      error.stack = shift + '🛫'.repeat(4000)
      reportError(error, 'home')
    }
    expect(fetchMock).toHaveBeenCalledTimes(2)
    for (const body of bodies()) {
      const text = `${body.message}${body.stack}`
      expect(text).toContain('🛫')
      expect(text).not.toMatch(/\p{Surrogate}/u)
    }
  })

  it('retire les adresses, les jetons et les textes cités', () => {
    expect(scrub('at f (https://boarding.example.org/assets/index-hXZx2vJW.js:1:234)')).toBe(
      'at f (/assets/index-hXZx2vJW.js:1:234)',
    )
    expect(scrub(`f@https://boarding.example.org/invitation/abc:1:2`)).toBe('f@(adresse)')
    expect(scrub('No match for /reinitialisation/abc-def')).toBe('No match for /reinitialisation/…')
    expect(scrub(`jeton ${TOKEN}`)).toBe('jeton …')
    expect(scrub(`Unexpected token 'h', "hello you" is not valid JSON`)).toBe(
      `Unexpected token 'h', "…" is not valid JSON`,
    )
    expect(scrub(`Cannot read properties of undefined (reading 'words')`)).toBe(
      `Cannot read properties of undefined (reading 'words')`,
    )
  })

  it("un mot de passe refusé n'est jamais dans l'erreur envoyée", async () => {
    // FastAPI rend la valeur refusée dans `input` ; une page d'erreur de proxy, tout un texte
    const detail = [{ type: 'password_too_common', input: 'motdepasse1', msg: 'trop courant' }]
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ detail }), { status: 422 }))
    const refused = await authApi.changePassword('ancien-secret', 'motdepasse1').catch((e) => e)
    expect(refused).toBeInstanceOf(ApiError)
    fetchMock.mockClear()
    reportError(refused, 'settings-account')
    expect(bodies()).toHaveLength(1)
    const sent = JSON.stringify(bodies())
    expect(sent).toContain('HTTP 422')
    expect(sent).not.toMatch(/ancien-secret|motdepasse1/)
  })
})
