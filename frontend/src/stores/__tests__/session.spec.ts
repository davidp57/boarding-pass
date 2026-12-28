import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Account, Profile } from '@/services/api'
import { accountDbName, legacyDbName, openUserDb } from '@/services/sync'

import { useAuthStore } from '../auth'
import { useGameStore } from '../game'
import { useProfileStore } from '../profile'

const PUBLIC_ID = '3b241101-e2bb-4255-8caf-4136c566a962'
const account: Account = {
  id: 3,
  publicId: PUBLIC_ID,
  username: 'pilot',
  role: 'learner',
  createdAt: '2026-12-20T18:04:11.123456Z',
}
/** Le même compte, tel que le donnait un serveur d'avant `publicId`. */
const { publicId: _publicId, ...oldAccount } = account
const serverProfile: Profile = {
  displayName: 'Pilot',
  timezone: 'Europe/Paris',
  level: 'beginner',
  activeThemes: [],
  voice: 'en-US',
  slowSpeech: false,
  genre: 'neutre',
  soundsEnabled: true,
  pronunciation: 'auto',
  rewards: [],
  updatedAt: '1970-01-01T00:00:00Z',
}

/** Faux backend minimal : `/auth/me`, `/profile` (dernier qui écrit gagne), `/events`. */
function backend() {
  const state = {
    online: true,
    profile: { ...serverProfile },
    session: true,
    puts: 0,
    account: account as Account,
    sent: [] as string[],
  }
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    if (!state.online) throw new TypeError('Failed to fetch')
    const path = url.replace('/api', '')
    if (!state.session && path !== '/auth/login') return json(401, { detail: 'Non connecté' })
    if (path === '/auth/me' || path === '/auth/login') return json(200, state.account)
    if (path === '/auth/logout') return new Response(null, { status: 204 })
    if (path === '/profile' && init.method === 'PUT') {
      state.puts += 1
      const sent = JSON.parse(init.body as string) as Profile
      if (Date.parse(sent.updatedAt) >= Date.parse(state.profile.updatedAt)) state.profile = sent
      return json(200, state.profile)
    }
    if (path === '/profile') return json(200, state.profile)
    if (path.startsWith('/events?')) return json(200, { events: [], nextAfter: 0, hasMore: false })
    if (path === '/events') {
      const ids = (JSON.parse(init.body as string) as { events: { id: string }[] }).events
      state.sent.push(...ids.map((e) => e.id))
      return json(200, { accepted: ids.map((e) => e.id), rejected: [] })
    }
    return json(404, { detail: 'Not Found' })
  })
  vi.stubGlobal('fetch', fetchMock)
  return state
}

/** Stockage en mémoire : Node 25 masque celui de jsdom par le sien, inactif sans fichier. */
function memoryStorage(): Storage {
  const items = new Map<string, string>()
  return {
    get length() {
      return items.size
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, String(value)),
  }
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  vi.stubGlobal('localStorage', memoryStorage())
  setActivePinia(createPinia())
})

afterEach(async () => {
  await useGameStore().close()
  await useProfileStore().close()
  vi.unstubAllGlobals()
})

describe('auth et profile stores', () => {
  it('ouvre la session, le profil et le journal au démarrage', async () => {
    backend()
    const auth = useAuthStore()
    await auth.init()
    expect(auth.status).toBe('authenticated')
    expect(useProfileStore().profile?.displayName).toBe('Pilot')
    expect(useGameStore().state).not.toBeNull()
  })

  it('hors ligne, reprend la dernière session et le profil en cache', async () => {
    const server = backend()
    await useAuthStore().init()
    await useGameStore().close()
    await useProfileStore().close()

    setActivePinia(createPinia())
    server.online = false
    const auth = useAuthStore()
    await auth.init()
    expect(auth.status).toBe('authenticated')
    expect(auth.account?.id).toBe(account.id)
    expect(useProfileStore().profile?.displayName).toBe('Pilot')
    expect(useGameStore().state).not.toBeNull()
  })

  it('compte neuf : seulement quand le serveur le confirme, et plus après une modification', async () => {
    const server = backend()
    await useAuthStore().init()
    expect(useProfileStore().untouched).toBe(true)
    await useGameStore().close()
    await useProfileStore().close()
    expect(useProfileStore().untouched).toBe(false)

    // Hors ligne, le cache a l'air neuf, mais le compte a pu servir sur un autre appareil
    setActivePinia(createPinia())
    server.online = false
    await useAuthStore().init()
    const profile = useProfileStore()
    expect(profile.profile?.updatedAt).toBe('1970-01-01T00:00:00Z')
    expect(profile.untouched).toBe(false)

    // Le serveur répond : le profil avait été modifié ailleurs
    server.online = true
    server.profile = { ...server.profile, updatedAt: '2026-12-01T10:00:00Z' }
    await profile.refresh()
    expect(profile.untouched).toBe(false)
  })

  it('un enregistrement vide suffit à ne plus être un compte neuf', async () => {
    const server = backend()
    await useAuthStore().init()
    const profile = useProfileStore()
    server.online = false
    const saving = profile.save({})
    expect(profile.untouched).toBe(false)
    await saving
    server.online = true
    await profile.refresh()
    expect(profile.untouched).toBe(false)
    expect(Date.parse(server.profile.updatedAt)).toBeGreaterThan(0)
  })

  it('serveur indisponible (503) : reprend aussi la dernière session', async () => {
    backend()
    await useAuthStore().init()
    await useGameStore().close()
    await useProfileStore().close()

    setActivePinia(createPinia())
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 503 })))
    const auth = useAuthStore()
    await auth.init()
    expect(auth.status).toBe('authenticated')
    expect(auth.account?.id).toBe(account.id)
  })

  it('réponse inattendue au démarrage : demande la connexion au lieu de rester bloquée', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 403 })))
    const auth = useAuthStore()
    await expect(auth.init()).rejects.toThrow('HTTP 403')
    expect(auth.status).toBe('anonymous')
  })

  it('une modification hors ligne part au retour du réseau', async () => {
    const server = backend()
    await useAuthStore().init()
    const profile = useProfileStore()

    server.online = false
    await profile.save({ slowSpeech: true })
    expect(profile.profile?.slowSpeech).toBe(true)
    expect(profile.dirty).toBe(true)

    server.online = true
    window.dispatchEvent(new Event('online'))
    await vi.waitFor(() => expect(profile.dirty).toBe(false))
    expect(server.profile.slowSpeech).toBe(true)
  })

  it('le serveur fait foi quand un autre appareil a écrit plus tard', async () => {
    const server = backend()
    await useAuthStore().init()
    const profile = useProfileStore()

    server.online = false
    await profile.save({ voice: 'en-GB' })
    // Pendant ce temps, un autre appareil a écrit dans le futur proche
    server.profile = { ...server.profile, voice: 'en-US', updatedAt: '2999-01-01T00:00:00Z' }
    server.online = true
    await profile.refresh()

    expect(profile.dirty).toBe(false)
    expect(profile.profile?.voice).toBe('en-US')
  })

  it('une session perdue (401) referme tout', async () => {
    const server = backend()
    const auth = useAuthStore()
    await auth.init()
    server.session = false
    await auth.handleUnauthorized()
    expect(auth.status).toBe('anonymous')
    expect(auth.account).toBeNull()
    expect(localStorage.getItem('bp.account')).toBeNull()
    expect(useGameStore().state).toBeNull()

    await auth.init()
    expect(auth.status).toBe('anonymous')
  })

  it('la déconnexion efface la session de l’appareil', async () => {
    backend()
    const auth = useAuthStore()
    await auth.init()
    await auth.logout()
    expect(auth.status).toBe('anonymous')
    expect(useProfileStore().profile).toBeNull()
  })
})

/** Ferme tout et repart de zéro, comme un relancement de l'app. */
async function relaunch() {
  await useGameStore().close()
  await useProfileStore().close()
  setActivePinia(createPinia())
  return useAuthStore()
}

const databases = async () => (await indexedDB.databases()).map((d) => d.name)
const cached = () => JSON.parse(localStorage.getItem('bp.account') ?? 'null') as Account | null

/** Un appareil en service avant la mise à jour, avec une action pas encore envoyée. */
async function deviceBeforeUpdate(): Promise<void> {
  localStorage.setItem('bp.account', JSON.stringify(oldAccount))
  const db = await openUserDb(legacyDbName(account.id))
  const event = {
    id: 'en-attente',
    ts: '2026-12-26T18:04:11+01:00',
    type: 'session_completed',
    payload: {},
  } as const
  await db.put('events', event)
  await db.put('outbox', event)
  await db.put('meta', { profile: serverProfile, dirty: false }, 'profile')
  db.close()
}

describe('mise à jour vers une base nommée par publicId', () => {
  it('en ligne : l’action en attente part, l’ancienne base disparaît', async () => {
    const server = backend()
    await deviceBeforeUpdate()
    await useAuthStore().init()
    await useGameStore().sync()
    expect(server.sent).toEqual(['en-attente'])
    expect(useGameStore().events).toHaveLength(1)
    expect(await databases()).toEqual([accountDbName(PUBLIC_ID)])
    expect(cached()?.publicId).toBe(PUBLIC_ID)
  })

  it('hors ligne : s’ouvre sur l’ancienne base, puis passe à la nouvelle sans couper la session', async () => {
    const server = backend()
    server.online = false
    await deviceBeforeUpdate()
    await useAuthStore().init()
    expect(useAuthStore().status).toBe('authenticated')
    expect(useGameStore().events).toHaveLength(1)
    expect(await databases()).toEqual([legacyDbName(account.id)])

    // Le réseau revient : le compte gardé reçoit son `publicId`, le journal reste ouvert
    server.online = true
    window.dispatchEvent(new Event('online'))
    await vi.waitFor(() => expect(cached()?.publicId).toBe(PUBLIC_ID))
    await useGameStore().record('session_completed', {})
    expect(useGameStore().events).toHaveLength(2)

    // Au lancement suivant, même hors ligne, tout est dans la nouvelle base
    server.online = false
    await (await relaunch()).init()
    expect(useGameStore().events).toHaveLength(2)
    expect(await databases()).toEqual([accountDbName(PUBLIC_ID)])
  })

  it('serveur pas encore à jour : tout marche sur l’ancienne base', async () => {
    const server = backend()
    server.account = oldAccount
    await deviceBeforeUpdate()
    await useAuthStore().init()
    await useGameStore().sync()
    expect(server.sent).toEqual(['en-attente'])
    expect(useAuthStore().accountKey).toBe('3')
    expect(await databases()).toEqual([legacyDbName(account.id)])

    server.account = account
    await (await relaunch()).init()
    expect(useGameStore().events).toHaveLength(1)
    expect(await databases()).toEqual([accountDbName(PUBLIC_ID)])
  })

  it('serveur revenu en arrière : l’app garde la base déjà reprise', async () => {
    const server = backend()
    await useAuthStore().init()
    server.account = oldAccount
    await (await relaunch()).init()
    expect(useAuthStore().accountKey).toBe(PUBLIC_ID)
    expect(cached()?.publicId).toBe(PUBLIC_ID)
    expect(await databases()).toEqual([accountDbName(PUBLIC_ID)])
  })

  it('serveur revenu en arrière puis remis à jour, après une déconnexion : rien ne se perd', async () => {
    const server = backend()
    await useAuthStore().init()
    server.account = oldAccount
    await useAuthStore().logout()
    await useAuthStore().login('pilot', 'mot-de-passe')
    expect(useAuthStore().accountKey).toBe(PUBLIC_ID)
    server.online = false
    await useGameStore().record('session_completed', {})

    server.online = true
    server.account = { ...account, publicId: 'nouveau' }
    await (await relaunch()).init()
    await useGameStore().sync()
    expect(server.sent).toHaveLength(1)
    expect(await databases()).toEqual([accountDbName('nouveau')])
  })

  it('autre serveur, même numéro : session perdue puis connexion, aucun mélange', async () => {
    const server = backend()
    await deviceBeforeUpdate()
    server.session = false
    await useAuthStore().init()
    expect(useAuthStore().status).toBe('anonymous')

    server.session = true
    server.account = { ...account, publicId: 'autre', createdAt: '2026-12-27T09:00:00Z' }
    await useAuthStore().login('pilot', 'mot-de-passe')
    expect(useGameStore().events).toHaveLength(0)
    expect(server.sent).toEqual([])
    expect(await databases()).toContain(legacyDbName(account.id))
  })

  it('une session perdue pendant la reprise n’ouvre rien', async () => {
    backend()
    await deviceBeforeUpdate()
    const auth = useAuthStore()
    auth.status = 'authenticated'
    const starting = auth.login('pilot', 'mot-de-passe')
    await new Promise((resolve) => setTimeout(resolve, 0))
    await auth.handleUnauthorized()
    await starting
    expect(auth.status).toBe('anonymous')
    expect(auth.account).toBeNull()
    await expect(useGameStore().record('session_completed', {})).rejects.toThrow('Journal fermé')
  })
})
