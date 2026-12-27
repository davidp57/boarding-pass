import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { memoryStorage } from '@/services/voice/__tests__/fakes'

import { page, recoverLostScreens, retryOrReload, screenLost } from '../chunks'

const health = vi.fn<() => Promise<Response>>()
const up = () => health.mockResolvedValue(new Response('{}', { status: 200 }))
const down = () => health.mockRejectedValue(new TypeError('hors ligne'))
const open = vi.spyOn(page, 'open').mockImplementation(() => undefined)
const reload = vi.spyOn(page, 'reload').mockImplementation(() => undefined)

beforeEach(() => {
  vi.clearAllMocks()
  screenLost.value = false
  vi.stubGlobal('fetch', health)
  vi.stubGlobal('sessionStorage', memoryStorage())
})
afterEach(() => vi.unstubAllGlobals())

describe('retryOrReload', () => {
  it('ne recharge pas quand le nouvel essai réussit', async () => {
    up()
    await retryOrReload(async () => true)
    expect(reload).not.toHaveBeenCalled()
  })

  it('recharge quand le serveur répond : le morceau n’existe plus', async () => {
    up()
    await retryOrReload(async () => false)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('sans réseau, garde la page : la recharger n’afficherait rien', async () => {
    down()
    await retryOrReload(async () => false)
    expect(reload).not.toHaveBeenCalled()
  })
})

describe('recoverLostScreens', () => {
  const onFailure = vi.fn()

  /** Routeur dont l'écran `/perdu` échoue comme un `import()` que Vite enveloppe. */
  function lostRouter(announced = true) {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: { template: '<i />' } },
        {
          path: '/perdu',
          component: () => {
            const error = new TypeError('Importing a module script failed.')
            if (announced)
              window.dispatchEvent(
                Object.assign(new Event('vite:preloadError'), { payload: error }),
              )
            return Promise.reject(error)
          },
        },
      ],
    })
    recoverLostScreens(router, onFailure)
    return router
  }
  const visit = (router: ReturnType<typeof lostRouter>) =>
    router.push('/perdu?x=1').catch(() => undefined)

  it('serveur à jour : ouvre à neuf l’écran demandé, une fois', async () => {
    up()
    const router = lostRouter()
    await router.push('/')
    await visit(router)
    await vi.waitFor(() => expect(open).toHaveBeenCalledWith('/perdu?x=1'))
    // Le rechargement n'a rien changé : pas de boucle
    await visit(router)
    await vi.waitFor(() => expect(onFailure).toHaveBeenCalled())
    expect(open).toHaveBeenCalledTimes(1)
  })

  it('hors ligne : reste sur l’écran en cours et le dit', async () => {
    down()
    const router = lostRouter()
    await router.push('/')
    await visit(router)
    await vi.waitFor(() => expect(onFailure).toHaveBeenCalled())
    expect(open).not.toHaveBeenCalled()
    expect(screenLost.value).toBe(false)
  })

  it('hors ligne au lancement : pas de page vide', async () => {
    down()
    await visit(lostRouter())
    await vi.waitFor(() => expect(screenLost.value).toBe(true))
  })

  it('laisse les autres erreurs tranquilles', async () => {
    up()
    const router = lostRouter(false)
    await router.push('/')
    await visit(router)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(open).not.toHaveBeenCalled()
    expect(onFailure).not.toHaveBeenCalled()
  })
})
