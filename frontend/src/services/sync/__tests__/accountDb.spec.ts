import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { openDB } from 'idb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { GameEvent } from '@/core/events'
import {
  EventQueue,
  accountDbName,
  legacyDbName,
  openUserDb,
  prepareAccountDb,
  rememberLegacyOwner,
  type UserDb,
} from '@/services/sync'

import { FakeServer } from './fakeServer'

const PUBLIC_ID = '3b241101-e2bb-4255-8caf-4136c566a962'
const OTHER_ID = '9f1b7a52-51c8-4d0e-9d51-0a4c1b0f7e11'
const account = { id: 1, publicId: PUBLIC_ID, createdAt: '2026-12-20T18:04:11.123456Z' }
const foreign = { id: 1, publicId: OTHER_ID, createdAt: '2026-12-27T09:00:00Z' }
const LEGACY = legacyDbName(1)
const CURRENT = accountDbName(PUBLIC_ID)

function event(id: string): GameEvent {
  return {
    id,
    ts: '2026-12-26T18:04:11+01:00',
    type: 'word_said',
    payload: { themeId: 'travel', wordId: id, ok: true },
  }
}

const profile = (displayName: string, updatedAt: string, dirty = false) => ({
  profile: { displayName, updatedAt },
  dirty,
})

/** Remplit l'ancienne base : `sent` déjà au serveur, `pending` encore en file d'envoi. */
async function fillLegacy(sent: string[], pending: string[]): Promise<void> {
  const db = await openUserDb(LEGACY)
  for (const id of [...sent, ...pending]) await db.put('events', event(id))
  for (const id of pending) await db.put('outbox', event(id))
  await db.put('meta', 42, 'cursor')
  await db.put('meta', profile('Pilot', '2026-12-26T10:00:00Z'), 'profile')
  db.close()
}

async function names(): Promise<string[]> {
  return (await indexedDB.databases()).map((d) => d.name!).sort()
}

async function content(name: string) {
  const db = await openUserDb(name)
  try {
    return {
      events: await db.getAllKeys('events'),
      outbox: await db.getAllKeys('outbox'),
      cursor: await db.get('meta', 'cursor'),
      profile: (await db.get('meta', 'profile')) as ReturnType<typeof profile> | undefined,
    }
  } finally {
    db.close()
  }
}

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

const tabs: UserDb[] = []

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  vi.stubGlobal('localStorage', memoryStorage())
})

afterEach(() => {
  for (const tab of tabs.splice(0)) tab.close()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('prepareAccountDb', () => {
  it('appareil neuf : la base du compte, sans créer l’ancienne', async () => {
    expect(await prepareAccountDb(account)).toBe(CURRENT)
    expect(await names()).not.toContain(LEGACY)
  })

  it('deux comptes de même numéro ont chacun leur base', async () => {
    const server = new FakeServer()
    const first = await EventQueue.open(await prepareAccountDb(account), {
      transport: server.transport(),
    })
    await first.record('session_completed', {})
    const second = await EventQueue.open(await prepareAccountDb(foreign), {
      transport: new FakeServer().transport(),
    })
    expect(await first.events()).toHaveLength(1)
    expect(await second.events()).toHaveLength(0)
    await Promise.all([first.close(), second.close()])
  })

  it('reprend tout, envoie la file et supprime l’ancienne base', async () => {
    await fillLegacy(['a', 'b'], ['c', 'd'])
    const name = await prepareAccountDb(account)

    expect(name).toBe(CURRENT)
    expect(await names()).toEqual([CURRENT])
    expect(await content(name)).toEqual({
      events: ['a', 'b', 'c', 'd'],
      outbox: ['c', 'd'],
      // Pas repris : tout le journal se relit une fois
      cursor: undefined,
      profile: profile('Pilot', '2026-12-26T10:00:00Z'),
    })

    const server = new FakeServer()
    const queue = await EventQueue.open(name, { transport: server.transport() })
    await queue.sync()
    expect(server.ids().sort()).toEqual(['c', 'd'])
    expect(await queue.pendingCount()).toBe(0)
    expect(await queue.events()).toHaveLength(4)
    await queue.close()
  })

  it('serveur sans publicId : l’ancienne base continue de servir', async () => {
    await fillLegacy(['a'], ['b'])
    expect(await prepareAccountDb({ id: 1, createdAt: account.createdAt })).toBe(LEGACY)
    expect((await content(LEGACY)).outbox).toEqual(['b'])
    expect(await names()).toEqual([LEGACY])
  })

  it('app fermée après la copie, avant la suppression : la reprise finit au lancement suivant', async () => {
    await fillLegacy(['a'], ['b'])
    // État laissé par la coupure : la copie est faite, et l'app a déjà ajouté une action
    const db = await openUserDb(CURRENT)
    for (const id of ['a', 'b', 'neuf']) await db.put('events', event(id))
    await db.put('outbox', event('neuf'))
    db.close()

    expect(await prepareAccountDb(account)).toBe(CURRENT)
    const after = await content(CURRENT)
    expect(after.events).toEqual(['a', 'b', 'neuf'])
    // `b` est peut-être déjà parti : le renvoyer est sans effet, l'oublier serait une perte
    expect(after.outbox).toEqual(['b', 'neuf'])
    expect(await names()).toEqual([CURRENT])
  })

  it.each([1, 3, 5])(
    'erreur à l’écriture nº %i : rien n’est copié à moitié, l’ancienne base sert encore',
    async (failing) => {
      await fillLegacy(['a', 'b'], ['c'])
      vi.spyOn(console, 'error').mockImplementation(() => {})
      const put = IDBObjectStore.prototype.put
      let count = 0
      const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
        this: IDBObjectStore,
        ...args
      ) {
        count += 1
        if (count === failing) {
          this.transaction.abort()
          throw new DOMException('plein', 'QuotaExceededError')
        }
        return put.apply(this, args)
      })
      expect(await prepareAccountDb(account)).toBe(LEGACY)
      expect(count).toBeGreaterThanOrEqual(failing)
      spy.mockRestore()

      expect(await content(CURRENT)).toMatchObject({ events: [], outbox: [] })
      expect(await content(LEGACY)).toMatchObject({ events: ['a', 'b', 'c'], outbox: ['c'] })

      // Au lancement suivant, tout passe
      expect(await prepareAccountDb(account)).toBe(CURRENT)
      expect(await content(CURRENT)).toMatchObject({ events: ['a', 'b', 'c'], outbox: ['c'] })
      expect(await names()).toEqual([CURRENT])
    },
  )

  it('un autre onglet tient l’ancienne base : ses écritures suivantes ne se perdent pas', async () => {
    await fillLegacy(['a'], ['b'])
    const oldTab = await openUserDb(LEGACY)
    tabs.push(oldTab)

    expect(await prepareAccountDb(account)).toBe(CURRENT)
    expect((await content(CURRENT)).events).toEqual(['a', 'b'])

    // L'autre onglet continue d'écrire dans l'ancienne, puis se ferme
    await oldTab.put('events', event('tard'))
    await oldTab.put('outbox', event('tard'))
    oldTab.close()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(await content(LEGACY)).toMatchObject({ events: ['a', 'b', 'tard'] })

    expect(await prepareAccountDb(account)).toBe(CURRENT)
    expect(await content(CURRENT)).toMatchObject({
      events: ['a', 'b', 'tard'],
      outbox: ['b', 'tard'],
    })
    expect(await names()).toEqual([CURRENT])
  })

  it('deux onglets reprennent la même base en même temps', async () => {
    await fillLegacy(['a', 'b'], ['c'])
    expect(await Promise.all([prepareAccountDb(account), prepareAccountDb(account)])).toEqual([
      CURRENT,
      CURRENT,
    ])
    expect(await content(CURRENT)).toMatchObject({ events: ['a', 'b', 'c'], outbox: ['c'] })
    await prepareAccountDb(account)
    expect(await names()).toEqual([CURRENT])
  })

  it('ancienne base verrouillée par un autre onglet : l’app s’ouvre quand même', async () => {
    await fillLegacy(['a'], ['b'])
    const oldTab = await openUserDb(LEGACY)
    tabs.push(oldTab)
    // Une demande de changement de version en attente bloque toute nouvelle ouverture
    const pending = openDB(LEGACY, 2).then((db) => db.close())
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await prepareAccountDb(account)).toBe(CURRENT)
    oldTab.close()
    await pending
    expect(await prepareAccountDb(account)).toBe(CURRENT)
    expect((await content(CURRENT)).outbox).toEqual(['b'])
  }, 10_000)

  it('le profil modifié hors ligne et pas encore envoyé l’emporte sur un plus ancien', async () => {
    await fillLegacy([], [])
    const legacy = await openUserDb(LEGACY)
    await legacy.put('meta', profile('Modifié', '2026-12-27T08:00:00Z', true), 'profile')
    legacy.close()
    const db = await openUserDb(CURRENT)
    await db.put('meta', profile('Ancien', '2026-12-26T08:00:00Z'), 'profile')
    db.close()
    await prepareAccountDb(account)
    expect((await content(CURRENT)).profile?.profile.displayName).toBe('Modifié')
  })

  it('ancienne base connue pour être celle d’un autre serveur : ni reprise ni supprimée', async () => {
    await fillLegacy(['a'], ['b'])
    localStorage.setItem('boarding-pass-rewards-seen-1', '["resto"]')
    rememberLegacyOwner({ id: 1, createdAt: account.createdAt })

    expect(await prepareAccountDb(foreign)).toBe(accountDbName(OTHER_ID))
    expect(await content(accountDbName(OTHER_ID))).toMatchObject({ events: [], outbox: [] })
    expect((await content(LEGACY)).outbox).toEqual(['b'])
    expect(localStorage.getItem('boarding-pass-rewards-seen-1')).toBe('["resto"]')

    // Son vrai compte la retrouve entière
    expect(await prepareAccountDb(account)).toBe(CURRENT)
    expect(await content(CURRENT)).toMatchObject({ events: ['a', 'b'], outbox: ['b'] })
    expect(await names()).not.toContain(LEGACY)
  })

  it('l’ancienne app face à un serveur à jour garde un publicId : le propriétaire reste connu', async () => {
    await fillLegacy(['a'], ['b'])
    rememberLegacyOwner(account)
    // Un autre compte ouvert ensuite ne prend pas la place du premier
    rememberLegacyOwner(foreign)
    expect(await prepareAccountDb(foreign)).toBe(accountDbName(OTHER_ID))
    expect((await content(LEGACY)).outbox).toEqual(['b'])
    expect(await prepareAccountDb(account)).toBe(CURRENT)
    expect((await content(CURRENT)).outbox).toEqual(['b'])
  })

  it('le serveur a changé le publicId du même compte : sa base est reprise', async () => {
    await prepareAccountDb(account)
    const db = await openUserDb(CURRENT)
    await db.put('events', event('hors-ligne'))
    await db.put('outbox', event('hors-ligne'))
    db.close()

    const renewed = { ...account, publicId: OTHER_ID }
    expect(await prepareAccountDb(renewed)).toBe(accountDbName(OTHER_ID))
    expect((await content(accountDbName(OTHER_ID))).outbox).toEqual(['hors-ligne'])
    expect(await names()).toEqual([accountDbName(OTHER_ID)])
  })

  it('publicId changé pendant qu’un onglet tient la base : la suite est reprise plus tard', async () => {
    await prepareAccountDb(account)
    const oldTab = await openUserDb(CURRENT)
    tabs.push(oldTab)
    const renewed = { ...account, publicId: OTHER_ID }
    await prepareAccountDb(renewed)
    await oldTab.put('outbox', event('tard'))
    oldTab.close()
    await new Promise((resolve) => setTimeout(resolve, 50))
    await prepareAccountDb(renewed)
    expect((await content(accountDbName(OTHER_ID))).outbox).toEqual(['tard'])
    expect(await names()).toEqual([accountDbName(OTHER_ID)])
  })

  it('le compte est gardé une fois la copie faite, avant toute suppression', async () => {
    await fillLegacy(['a'], ['b'])
    let seen: Promise<string[]> | undefined
    await prepareAccountDb(account, () => (seen = names()))
    expect(await seen).toEqual([CURRENT, LEGACY])
    expect(await names()).toEqual([CURRENT])
  })

  it('les récompenses déjà montrées suivent le compte', async () => {
    localStorage.setItem('boarding-pass-rewards-seen-1', '["resto"]')
    await prepareAccountDb(account)
    expect(localStorage.getItem(`boarding-pass-rewards-seen-${PUBLIC_ID}`)).toBe('["resto"]')
    expect(localStorage.getItem('boarding-pass-rewards-seen-1')).toBeNull()
  })
})
