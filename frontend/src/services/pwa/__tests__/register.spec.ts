import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** Ce que l'app passe à `registerSW`, et ce que `registerSW` lui rend. */
const sw = vi.hoisted(() => ({
  options: {} as {
    onNeedRefresh: () => void
    onRegisteredSW: (url: string, registration: unknown) => void
  },
  activate: vi.fn(() => Promise.resolve()),
}))
vi.mock('virtual:pwa-register', () => ({
  registerSW: (options: typeof sw.options) => {
    sw.options = options
    return sw.activate
  },
}))

class Worker extends EventTarget {
  state = 'installed'
  become(state: string) {
    this.state = state
    this.dispatchEvent(new Event('statechange'))
  }
}

const MINUTE = 60_000
let listeners: AbortController

/** Module neuf, comme à l'ouverture de l'app, avec un service worker enregistré. */
async function launch() {
  vi.resetModules()
  const register = await import('../register')
  const { page } = await import('../chunks')
  const reload = vi.spyOn(page, 'reload').mockImplementation(() => undefined)
  const update = vi.fn(() => Promise.resolve())
  const registration = { waiting: null as Worker | null, update }
  register.registerServiceWorker()
  sw.options.onRegisteredSW('/sw.js', registration)
  /** Une nouvelle version finit de s'installer et attend. */
  const arrive = () => {
    registration.waiting = new Worker()
    sw.options.onNeedRefresh()
    return registration.waiting
  }
  return { ...register, reload, update, registration, arrive }
}

function show(visibility: 'visible' | 'hidden') {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(visibility)
  document.dispatchEvent(new Event('visibilitychange'))
  return flushPromises()
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('navigator', { serviceWorker: {} })
  sw.activate.mockClear()
  // Chaque lancement écoute `document` : ses écouteurs partent avec le test
  listeners = new AbortController()
  const add = document.addEventListener.bind(document)
  vi.spyOn(document, 'addEventListener').mockImplementation(
    (type: string, listener: EventListenerOrEventListenerObject) =>
      add(type, listener, { signal: listeners.signal }),
  )
})
afterEach(() => {
  listeners.abort()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('recherche d’une nouvelle version', () => {
  it('à chaque retour au premier plan, avec un délai minimum', async () => {
    const { update, CHECK_GAP } = await launch()
    // L'enregistrement vient de chercher
    await show('visible')
    expect(update).not.toHaveBeenCalled()

    vi.advanceTimersByTime(CHECK_GAP)
    await show('hidden')
    expect(update).not.toHaveBeenCalled()
    await show('visible')
    expect(update).toHaveBeenCalledTimes(1)
    await show('visible')
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('hors ligne : aucun rejet non géré, et le retour suivant réessaie sans attendre', async () => {
    const { update, CHECK_GAP } = await launch()
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    update.mockRejectedValueOnce(new TypeError('Load failed'))
    vi.advanceTimersByTime(CHECK_GAP)
    await show('visible')
    await show('visible')
    expect(update).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
    await new Promise((resolve) => setTimeout(resolve))
    process.off('unhandledRejection', unhandled)
    expect(unhandled).not.toHaveBeenCalled()
  })

  it('toutes les heures pour une app restée ouverte', async () => {
    const { update } = await launch()
    await vi.advanceTimersByTimeAsync(60 * MINUTE)
    expect(update).toHaveBeenCalledTimes(1)
  })
})

describe('installation automatique', () => {
  it('au retour de 30 minutes d’absence, pas avant', async () => {
    const { arrive } = await launch()
    arrive()
    await show('hidden')
    vi.advanceTimersByTime(29 * MINUTE)
    await show('visible')
    expect(sw.activate).not.toHaveBeenCalled()
    await show('hidden')
    vi.advanceTimersByTime(30 * MINUTE)
    await show('visible')
    expect(sw.activate).toHaveBeenCalledTimes(1)
  })
})

describe('applyUpdate', () => {
  it('recharge dès que la nouvelle version est active', async () => {
    const { applyUpdate, updating, arrive, reload } = await launch()
    const worker = arrive()
    void applyUpdate()
    // Un second appui n'en lance pas une autre
    void applyUpdate()
    expect(sw.activate).toHaveBeenCalledTimes(1)
    expect(updating.value).toBe(true)
    worker.become('activating')
    expect(reload).not.toHaveBeenCalled()
    worker.become('activated')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('sans rechargement, rend la main et le dit ; un nouvel essai repart de zéro', async () => {
    const { applyUpdate, updating, updateStalled, arrive, reload, RELOAD_TIMEOUT } = await launch()
    arrive()
    const done = applyUpdate()
    await vi.advanceTimersByTimeAsync(RELOAD_TIMEOUT)
    expect(await done).toBe(false)
    expect(reload).not.toHaveBeenCalled()
    expect(updating.value).toBe(false)
    expect(updateStalled.value).toBe(true)

    void applyUpdate()
    expect(updating.value).toBe(true)
    expect(updateStalled.value).toBe(false)
    expect(sw.activate).toHaveBeenCalledTimes(2)
  })

  it('active sans que la page l’ait appris : recharge à la fin du délai', async () => {
    const { applyUpdate, arrive, registration, reload, RELOAD_TIMEOUT } = await launch()
    arrive()
    void applyUpdate()
    registration.waiting = null
    await vi.advanceTimersByTimeAsync(RELOAD_TIMEOUT)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('déjà installée par un autre onglet : recharge tout de suite', async () => {
    const { applyUpdate, arrive, registration, reload } = await launch()
    arrive()
    registration.waiting = null
    void applyUpdate()
    expect(reload).toHaveBeenCalledTimes(1)
  })
})
