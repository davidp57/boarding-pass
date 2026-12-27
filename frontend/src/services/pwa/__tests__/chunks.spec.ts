import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

import { memoryStorage } from '@/services/voice/__tests__/fakes'

import { isChunkError, page, recoverLostScreens, screenLost, useRetry } from '../chunks'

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

describe('useRetry', () => {
  it('ne recharge pas quand le nouvel essai réussit', async () => {
    up()
    await useRetry(async () => true)()
    expect(reload).not.toHaveBeenCalled()
  })

  it('recharge quand le serveur répond : le morceau n’existe plus', async () => {
    up()
    await useRetry(async () => false)()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('sans réseau, garde la page : la recharger n’afficherait rien', async () => {
    down()
    await useRetry(async () => false)()
    expect(reload).not.toHaveBeenCalled()
  })

  it('ne recharge pas si l’écran a été quitté pendant l’essai', async () => {
    up()
    const scope = effectScope()
    const retry = scope.run(() => useRetry(async () => false))!
    const done = retry()
    scope.stop()
    await done
    expect(health).toHaveBeenCalled()
    expect(reload).not.toHaveBeenCalled()
  })
})

describe('recoverLostScreens', () => {
  const onFailure = vi.fn()
  const onDefect = vi.fn()

  /** Routeur dont l'écran `/perdu` échoue comme un `import()` que Vite enveloppe. */
  function lostRouter(announced = true) {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: { template: '<i />' } },
        { path: '/ailleurs', component: { template: '<i />' } },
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
    recoverLostScreens(router, onFailure, onDefect)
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
    // Et ce n'est plus un morceau périmé : le journal du serveur doit le savoir
    expect(onDefect).toHaveBeenCalledTimes(1)
    expect(isChunkError(onDefect.mock.calls[0]![0])).toBe(false)
  })

  it('parti ailleurs pendant l’attente : rien ne s’ouvre à la place', async () => {
    let answer!: (response: Response) => void
    health.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const router = lostRouter()
    await router.push('/')
    await visit(router)
    await router.push('/ailleurs')
    answer(new Response('{}', { status: 200 }))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(open).not.toHaveBeenCalled()
    expect(onFailure).not.toHaveBeenCalled()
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
