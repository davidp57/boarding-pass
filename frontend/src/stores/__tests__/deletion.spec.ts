// Suppression du compte : ce qui s'efface de l'appareil, et ce qui n'y touche jamais.
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError, NetworkError, WRONG_PASSWORD, setUnauthorizedHandler } from '@/services/api'
import type { Account } from '@/services/api'
import { accountDbName, legacyDbName, openUserDb } from '@/services/sync'
import { baseProfile, memoryStorage } from '@/views/__tests__/gameFixture'

import { DeletionUnconfirmed, useAuthStore } from '../auth'
import { useGameStore } from '../game'
import { useProfileStore } from '../profile'

const account: Account = {
  id: 3,
  publicId: '3b241101-e2bb-4255-8caf-4136c566a962',
  username: 'you',
  role: 'learner',
  createdAt: '2026-12-20T18:04:11Z',
}
const OTHER_ID = '9f0c1c5e-0f43-4c0f-9d6b-3c1b0a6d2e11'
const DB = accountDbName(account.publicId!)

type DeleteAnswer = 'ok' | 'lost-after' | 'lost-before' | 'wrong' | 'last-admin' | '401'

function backend() {
  const state = {
    online: true,
    session: true,
    exists: true,
    onDelete: 'ok' as DeleteAnswer,
    /** `null` : le serveur ne sait pas répondre à la question. */
    knowsStatus: true,
    events: [] as string[],
    account: account as Account,
  }
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      if (!state.online) throw new TypeError('Failed to fetch')
      const path = url.replace('/api', '')
      if (path.startsWith('/auth/accounts/')) {
        return state.knowsStatus
          ? json(200, { exists: state.exists })
          : json(404, { detail: 'Not Found' })
      }
      if (path === '/auth/login') {
        state.session = true
        return json(200, state.account)
      }
      if (!state.session) return json(401, { detail: 'session invalide' })
      if (path === '/auth/me' && init.method === 'DELETE') {
        const answer = state.onDelete
        if (answer === 'wrong') return json(401, { detail: WRONG_PASSWORD })
        if (answer === 'last-admin') return json(409, { detail: 'dernier admin du serveur' })
        if (answer === '401') {
          state.session = false
          return json(401, { detail: 'session invalide' })
        }
        if (answer === 'lost-before') throw new TypeError('coupé')
        state.exists = false
        state.session = false
        if (answer === 'lost-after') throw new TypeError('coupé')
        return new Response(null, { status: 204 })
      }
      if (path === '/auth/me') return json(200, state.account)
      if (path === '/profile') return json(200, baseProfile)
      if (path.startsWith('/events?'))
        return json(200, { events: [], nextAfter: 0, hasMore: false })
      if (path === '/events') {
        const sent = (JSON.parse(init.body as string) as { events: { id: string }[] }).events
        state.events.push(...sent.map((e) => e.id))
        return json(200, { accepted: sent.map((e) => e.id), rejected: [] })
      }
      return json(404, { detail: 'Not Found' })
    }),
  )
  return state
}

const databases = async () => (await indexedDB.databases()).map((d) => d.name).sort()
const keys = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!)

/** Un autre compte sur le même appareil, avec le même numéro sur un autre serveur. */
async function otherAccount(): Promise<string[]> {
  ;(await openUserDb(accountDbName(OTHER_ID))).close()
  const mine = {
    [`boarding-pass-public-id-3-2026-01-01T00:00:00Z`]: OTHER_ID,
    [`boarding-pass-rewards-seen-${OTHER_ID}`]: '["r"]',
    [`boarding-pass-session-${OTHER_ID}`]: '{}',
    [`bp.asrMode`]: 'server',
    [`bp.appearance`]: 'dark',
  }
  for (const [key, value] of Object.entries(mine)) localStorage.setItem(key, value)
  return Object.keys(mine)
}

async function relaunch() {
  await useGameStore().close()
  await useProfileStore().close()
  setActivePinia(createPinia())
  return useAuthStore()
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  vi.stubGlobal('localStorage', memoryStorage())
  setActivePinia(createPinia())
  // Comme dans main.ts
  setUnauthorizedHandler(() => void useAuthStore().handleUnauthorized())
})
afterEach(async () => {
  setUnauthorizedHandler(null)
  await useGameStore().close()
  await useProfileStore().close()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('suppression du compte', () => {
  it('efface la base et les clés du compte, rien d’un autre', async () => {
    backend()
    const others = await otherAccount()
    const auth = useAuthStore()
    await auth.init()
    localStorage.setItem(`boarding-pass-rewards-seen-${account.publicId}`, '[]')
    // Séance en pause, rangée sous `accountKey` : le numéro si le `publicId` manquait
    localStorage.setItem(`boarding-pass-session-${auth.accountKey}`, '{}')
    localStorage.setItem(`boarding-pass-session-${account.id}`, '{}')
    // Une ancienne base du même compte, pas encore reprise (un autre onglet la tenait)
    ;(await openUserDb(legacyDbName(account.id))).close()
    expect(await databases()).toContain(DB)

    await auth.deleteAccount('mot-de-passe')
    expect(auth.status).toBe('anonymous')
    expect(await databases()).toEqual([accountDbName(OTHER_ID)])
    expect(keys().sort()).toEqual(others.sort())
  })

  it('garde l’ancienne base quand elle est notée à un autre compte', async () => {
    backend()
    localStorage.setItem('boarding-pass-legacy-owner-3', '2026-01-01T00:00:00Z')
    ;(await openUserDb(legacyDbName(account.id))).close()
    const auth = useAuthStore()
    await auth.init()
    await auth.deleteAccount('mot-de-passe')
    expect(await databases()).toEqual([legacyDbName(account.id)])
    expect(keys()).toEqual(['boarding-pass-legacy-owner-3'])
  })

  it('hors ligne : refusée tout de suite, rien ne part ni ne s’efface', async () => {
    backend()
    const auth = useAuthStore()
    await auth.init()
    const before = keys()
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await expect(auth.deleteAccount('mot-de-passe')).rejects.toBeInstanceOf(NetworkError)
    expect(auth.status).toBe('authenticated')
    expect(keys()).toEqual(before)
    expect(await databases()).toEqual([DB])
  })

  it.each(['wrong', 'last-admin'] as const)('refusée (%s) : tout reste', async (answer) => {
    const server = backend()
    const auth = useAuthStore()
    await auth.init()
    const before = keys()
    server.onDelete = answer
    await expect(auth.deleteAccount('mot-de-passe')).rejects.toBeInstanceOf(ApiError)
    expect(auth.status).toBe('authenticated')
    expect(keys()).toEqual(before)
    expect(await databases()).toEqual([DB])
  })

  it('réponse perdue, serveur joignable : le compte n’existe plus, l’appareil s’efface', async () => {
    const server = backend()
    const auth = useAuthStore()
    await auth.init()
    server.onDelete = 'lost-after'
    await auth.deleteAccount('mot-de-passe')
    expect(auth.status).toBe('anonymous')
    expect(await databases()).toEqual([])
    expect(keys()).toEqual([])
  })

  it('demande perdue à l’aller : le compte reste, avec un message', async () => {
    const server = backend()
    const auth = useAuthStore()
    await auth.init()
    server.onDelete = 'lost-before'
    await expect(auth.deleteAccount('mot-de-passe')).rejects.toBeInstanceOf(NetworkError)
    expect(auth.status).toBe('authenticated')
    expect(await databases()).toEqual([DB])
  })

  it('réponse perdue puis réseau coupé : pas de compte fantôme au lancement suivant', async () => {
    const server = backend()
    const auth = useAuthStore()
    await auth.init()
    server.onDelete = 'lost-after'
    server.knowsStatus = false
    await expect(auth.deleteAccount('mot-de-passe')).rejects.toBeInstanceOf(DeletionUnconfirmed)
    expect(await databases()).toEqual([DB])

    // Hors ligne, on ne sait toujours pas : rien ne s'efface
    server.online = false
    await (await relaunch()).init()
    expect(await databases()).toEqual([DB])

    server.online = true
    server.knowsStatus = true
    const again = await relaunch()
    await again.init()
    expect(again.status).toBe('anonymous')
    expect(await databases()).toEqual([])
    expect(keys()).toEqual([])
  })

  it('au retour du réseau, la session ouverte sur un compte disparu se ferme', async () => {
    const server = backend()
    const auth = useAuthStore()
    await auth.init()
    server.onDelete = 'lost-after'
    server.knowsStatus = false
    await auth.deleteAccount('mot-de-passe').catch(() => undefined)
    server.knowsStatus = true
    expect(await auth.settleDeletions()).toBe(true)
    expect(auth.status).toBe('anonymous')
    expect(await databases()).toEqual([])
  })

  it('un autre onglet tient la base : effacée au lancement suivant', async () => {
    const server = backend()
    const auth = useAuthStore()
    await auth.init()
    // Une connexion qui ne se ferme pas quand on le lui demande
    const held = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open(DB)
      request.onsuccess = () => resolve(request.result)
    })
    await auth.deleteAccount('mot-de-passe')
    expect(auth.status).toBe('anonymous')
    expect(keys()).toEqual([`bp.deletion-${account.publicId}`])
    held.close()
    expect(server.exists).toBe(false)
    await (await relaunch()).init()
    expect(await databases()).toEqual([])
    expect(keys()).toEqual([])
  })
})

describe('session fermée depuis un autre appareil', () => {
  it('les actions en attente restent, et partent après la reconnexion', async () => {
    const server = backend()
    const auth = useAuthStore()
    await auth.init()
    server.online = false
    await useGameStore().record('session_completed', {})
    server.online = true
    server.session = false
    await useGameStore().sync()
    await vi.waitFor(() => expect(auth.status).toBe('anonymous'))
    expect(server.events).toEqual([])
    expect(await databases()).toEqual([DB])

    await auth.login('you', 'nouveau-mot')
    await useGameStore().sync()
    expect(server.events).toHaveLength(1)
  })

  it('une suppression refusée faute de session n’efface rien', async () => {
    const server = backend()
    const auth = useAuthStore()
    await auth.init()
    server.onDelete = '401'
    await expect(auth.deleteAccount('mot-de-passe')).rejects.toBeInstanceOf(ApiError)
    await vi.waitFor(() => expect(auth.status).toBe('anonymous'))
    expect(await databases()).toEqual([DB])
  })
})
