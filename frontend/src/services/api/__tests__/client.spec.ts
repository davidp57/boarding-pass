import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  ApiError,
  ME_TIMEOUT_MS,
  NetworkError,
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
