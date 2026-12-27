import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'

import { useScreenAwake, useWakeLock } from '../wakeLock'

/** API simulée : compte les verrous tenus. */
function stubWakeLock() {
  const state = { held: 0, request: vi.fn() }
  state.request.mockImplementation(async () => {
    state.held += 1
    let free = false
    return {
      release: async () => {
        if (!free) state.held -= 1
        free = true
      },
      addEventListener: () => undefined,
    }
  })
  vi.stubGlobal('navigator', { wakeLock: { request: state.request } })
  return state
}

function show(visibility: 'visible' | 'hidden') {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(visibility)
  document.dispatchEvent(new Event('visibilitychange'))
  return flushPromises()
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('useScreenAwake', () => {
  it('pris au début, relâché en arrière-plan, repris au retour, relâché au bilan', async () => {
    const lock = stubWakeLock()
    const flying = ref(false)
    const scope = effectScope()
    scope.run(() => useScreenAwake(() => flying.value))
    expect(lock.request).not.toHaveBeenCalled()

    flying.value = true
    await nextTick()
    await flushPromises()
    expect(lock.held).toBe(1)
    await show('hidden')
    expect(lock.held).toBe(0)
    await show('visible')
    expect(lock.held).toBe(1)

    flying.value = false
    await nextTick()
    await flushPromises()
    expect(lock.held).toBe(0)
    // Séance finie : un retour au premier plan ne le reprend pas
    await show('hidden')
    await show('visible')
    expect(lock.held).toBe(0)
    scope.stop()
  })

  it('relâché quand la page se démonte', async () => {
    const lock = stubWakeLock()
    const scope = effectScope()
    scope.run(() => useScreenAwake(() => true))
    await flushPromises()
    expect(lock.held).toBe(1)
    scope.stop()
    await flushPromises()
    expect(lock.held).toBe(0)
  })

  it('un retour au premier plan pendant la demande ne prend pas deux verrous', async () => {
    const lock = stubWakeLock()
    const scope = effectScope()
    scope.run(() => useScreenAwake(() => true))
    await show('visible')
    expect(lock.request).toHaveBeenCalledTimes(1)
    scope.stop()
    await flushPromises()
    expect(lock.held).toBe(0)
  })

  it('page cachée puis revenue pendant la demande : le verrou est repris', async () => {
    const lock = stubWakeLock()
    const take = lock.request.getMockImplementation()!
    // La demande échoue parce que la page est cachée, et ne le dit qu'après le retour
    let refuse = () => {}
    lock.request.mockImplementationOnce(
      () => new Promise((_, reject) => (refuse = () => reject(new Error('page cachée')))),
    )
    const scope = effectScope()
    scope.run(() => useScreenAwake(() => true))
    await show('hidden')
    await show('visible')
    refuse()
    await flushPromises()
    expect(lock.held).toBe(1)
    expect(lock.request).toHaveBeenCalledTimes(2)
    scope.stop()
    await flushPromises()

    // Un refus durable, page restée visible, n'est pas redemandé en boucle
    lock.request.mockClear().mockRejectedValue(new Error('non'))
    const refused = effectScope()
    refused.run(() => useScreenAwake(() => true))
    await flushPromises()
    expect(lock.request).toHaveBeenCalledTimes(1)
    refused.stop()
    lock.request.mockImplementation(take)
  })

  it('sans l’API, ou refusé, ne lève rien', async () => {
    vi.stubGlobal('navigator', {})
    const scope = effectScope()
    const lock = scope.run(() => useWakeLock())!
    await lock.acquire()
    expect(lock.status.value).toBe('unsupported')
    vi.stubGlobal('navigator', { wakeLock: { request: () => Promise.reject(new Error('non')) } })
    const refused = scope.run(() => useWakeLock())!
    await refused.acquire()
    expect(refused.status.value).toBe('off')
    scope.stop()
  })
})
