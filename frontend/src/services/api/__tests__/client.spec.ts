import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  ApiError,
  ME_TIMEOUT_MS,
  NetworkError,
  SESSION_CHANGE_TIMEOUT_MS,
  WRONG_PASSWORD,
  authApi,
  isTransient,
  profileApi,
  setUnauthorizedHandler,
} from '@/services/api'

function respond(status: number, body?: unknown, headers: Record<string, string> = {}) {
  const fetchMock = vi
    .fn()
    .mockResolvedValue(
      new Response(body === undefined ? null : JSON.stringify(body), { status, headers }),
    )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
  setUnauthorizedHandler(null)
})

describe('client API', () => {
  it('envoie le cookie de session et du JSON', async () => {
    const fetchMock = respond(200, { id: 1, username: 'pilot', role: 'learner', createdAt: '' })
    const account = await authApi.login('pilot', 'secret-secret')
    expect(account.username).toBe('pilot')
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('/api/auth/login')
    expect(init.credentials).toBe('include')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual({ username: 'pilot', password: 'secret-secret' })
  })

  it('renvoie une ApiError typée avec le détail du serveur', async () => {
    respond(409, { detail: 'Identifiant déjà pris' })
    const error = await authApi.register('t', 'pilot', 'secret-secret').catch((e) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(409)
    expect(error.message).toBe('Identifiant déjà pris')
    expect(isTransient(error)).toBe(false)
  })

  it('lit Retry-After sur un 429', async () => {
    respond(429, { detail: 'Trop d’essais' }, { 'Retry-After': '30' })
    const error = await authApi.login('pilot', 'x').catch((e) => e)
    expect(error.retryAfter).toBe(30)
    expect(isTransient(error)).toBe(true)
  })

  it('renvoie une NetworkError quand le serveur est injoignable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const error = await profileApi.get().catch((e) => e)
    expect(error).toBeInstanceOf(NetworkError)
    expect(isTransient(error)).toBe(true)
  })

  it('un 401 sur une route protégée appelle le gestionnaire de session perdue', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    respond(401, { detail: 'Non connecté' })
    await expect(profileApi.get()).rejects.toBeInstanceOf(ApiError)
    expect(handler).toHaveBeenCalledOnce()
  })

  it('un 401 attendu (mauvais mot de passe, pas de session) ne l’appelle pas', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    respond(401, { detail: 'Identifiants invalides' })
    await expect(authApi.login('pilot', 'faux')).rejects.toMatchObject({ status: 401 })
    respond(401)
    await expect(authApi.me()).rejects.toMatchObject({ status: 401 })
    expect(handler).not.toHaveBeenCalled()
  })

  it('« qui suis-je ? » abandonne un serveur muet : NetworkError, donc reprise hors ligne', async () => {
    vi.useFakeTimers()
    // Un fetch qui ne répond jamais, sauf à être abandonné par son signal
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) =>
            init.signal?.addEventListener('abort', () => reject(init.signal?.reason)),
          ),
      ),
    )
    const pending = authApi.me().catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(ME_TIMEOUT_MS)
    expect(await pending).toBeInstanceOf(NetworkError)
    vi.useRealTimers()
  })

  it('accepte une réponse sans corps', async () => {
    respond(204)
    await expect(authApi.logout()).resolves.toBeNull()
  })
})

describe('changement de session', () => {
  const json = (status: number, body: unknown = {}) =>
    new Response(JSON.stringify(body), { status })

  /** Serveur à cookie unique : le renouvellement remplace la session par une neuve. */
  function server() {
    const calls: string[] = []
    const pending: { path: string; answer: (response: Response) => void }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        const path = url.replace('/api', '')
        calls.push(path)
        return new Promise<Response>((answer) => pending.push({ path, answer }))
      }),
    )
    const tick = () => new Promise((resolve) => setTimeout(resolve, 0))
    return {
      calls,
      tick,
      /** Répond à la plus ancienne requête en attente sur ce chemin. */
      async answer(path: string, response: Response) {
        const i = pending.findIndex((p) => p.path === path)
        pending.splice(i, 1)[0]!.answer(response)
        await tick()
      },
    }
  }

  it('attend les requêtes en cours, et retient les suivantes', async () => {
    const { calls, tick, answer } = server()
    const before = profileApi.get()
    await tick()
    const change = authApi.changePassword('ancien', 'nouveau-mot')
    const after = profileApi.get()
    await tick()
    expect(calls).toEqual(['/profile'])
    await answer('/profile', json(200))
    expect(calls).toEqual(['/profile', '/auth/password'])
    await answer('/auth/password', json(200))
    expect(calls).toEqual(['/profile', '/auth/password', '/profile'])
    await answer('/profile', json(200))
    await Promise.all([before, change, after])
  })

  it('une requête trop lente, refusée avec l’ancien cookie, repart sans déconnecter', async () => {
    vi.useFakeTimers()
    const lost = vi.fn()
    setUnauthorizedHandler(lost)
    const { calls, answer } = server()
    const flush = () => vi.advanceTimersByTimeAsync(1)
    const slow = profileApi.get()
    await flush()
    const change = authApi.logoutOthers()
    await vi.advanceTimersByTimeAsync(6000)
    expect(calls).toEqual(['/profile', '/auth/logout-others'])
    void answer('/auth/logout-others', json(200))
    await flush()
    await change
    void answer('/profile', json(401, { detail: 'session invalide' }))
    await flush()
    void answer('/profile', json(200, { displayName: 'you' }))
    await flush()
    await expect(slow).resolves.toEqual({ displayName: 'you' })
    expect(lost).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('mauvais mot de passe : la session reste ; session fermée : elle est perdue', async () => {
    const lost = vi.fn()
    setUnauthorizedHandler(lost)
    respond(401, { detail: WRONG_PASSWORD })
    await expect(authApi.deleteAccount('x')).rejects.toThrow(WRONG_PASSWORD)
    expect(lost).not.toHaveBeenCalled()
    respond(401, { detail: 'session invalide' })
    await expect(authApi.changePassword('x', 'y')).rejects.toBeInstanceOf(ApiError)
    expect(lost).toHaveBeenCalledOnce()
  })

  it('un changement raté laisse passer la suite', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(authApi.logoutOthers()).rejects.toBeInstanceOf(NetworkError)
    respond(200, { displayName: 'you' })
    await expect(profileApi.get()).resolves.toBeTruthy()
  })

  it.each([
    ['changer de mot de passe', () => authApi.changePassword('ancien', 'nouveau')],
    ['déconnecter les autres', () => authApi.logoutOthers()],
    ['supprimer le compte', () => authApi.deleteAccount('secret')],
  ])('%s : un serveur muet ne bloque pas les autres requêtes sans fin', async (_name, change) => {
    vi.useFakeTimers()
    try {
      const fetchMock = vi.fn((path: string, init: RequestInit) =>
        path === '/api/profile'
          ? Promise.resolve(new Response('{}'))
          : new Promise<Response>((_, reject) => {
              init.signal?.addEventListener('abort', () => reject(new Error('abandonnée')))
            }),
      )
      vi.stubGlobal('fetch', fetchMock)
      const changing = change().catch((error: unknown) => error)
      const waiting = profileApi.get()
      await vi.advanceTimersByTimeAsync(SESSION_CHANGE_TIMEOUT_MS - 1)
      expect(fetchMock).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1)
      expect(await changing).toBeInstanceOf(NetworkError)
      await waiting
      expect(fetchMock).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('compte encore là : seul un « non » explicite compte', async () => {
    respond(200, { exists: false })
    expect(await authApi.accountExists('p')).toBe(false)
    respond(200, { exists: true })
    expect(await authApi.accountExists('p')).toBe(true)
    respond(200, { autre: 1 })
    expect(await authApi.accountExists('p')).toBe(true)
    respond(404, { detail: 'Not Found' })
    await expect(authApi.accountExists('p')).rejects.toBeInstanceOf(ApiError)
  })
})
