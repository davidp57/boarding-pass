import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { computeState } from '@/core/state'
import { EventQueue, accountDbName, type EventQueueOptions } from '@/services/sync'

import { FakeServer } from './fakeServer'

const DB_NAME = accountDbName('7d9f2c1e-0000-4000-8000-000000000007')
const word = (wordId: string) => ({ themeId: 'travel', wordId, ok: true })

const PROFILE = {
  id: '7',
  timezone: 'Europe/Paris',
  genre: 'neutre' as const,
  activeThemes: [],
  rewards: [],
}

/** Un appareil neuf : sa propre base IndexedDB, comme un autre téléphone. */
function newDevice(): void {
  globalThis.indexedDB = new IDBFactory()
}

let server: FakeServer
let online: boolean
const opened: EventQueue[] = []

async function openQueue(options: EventQueueOptions = {}): Promise<EventQueue> {
  const queue = await EventQueue.open(DB_NAME, {
    transport: server.transport(),
    isOnline: () => online,
    random: () => 1,
    ...options,
  })
  opened.push(queue)
  return queue
}

beforeEach(() => {
  newDevice()
  server = new FakeServer()
  online = true
})

afterEach(async () => {
  await Promise.all(opened.splice(0).map((q) => q.close()))
  vi.useRealTimers()
})

describe('EventQueue', () => {
  it('crée des événements à id UUID v4 et horodatage avec décalage', async () => {
    const queue = await openQueue()
    const event = await queue.record('word_said', word('breakfast'))
    expect(event.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    )
    expect(event.ts).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}[+-]\d\d:\d\d$/)
    expect(await queue.events()).toEqual([event])
  })

  it('garde les événements hors ligne et les envoie une seule fois au retour du réseau', async () => {
    online = false
    const queue = await openQueue()
    queue.start()
    await queue.record('word_said', word('breakfast'))
    await queue.record('word_said', word('room'))
    await queue.sync()

    expect(queue.status).toBe('offline')
    expect(await queue.pendingCount()).toBe(2)
    expect(server.posts).toBe(0)

    online = true
    window.dispatchEvent(new Event('online'))
    await queue.sync()

    expect(queue.status).toBe('idle')
    expect(await queue.pendingCount()).toBe(0)
    expect(server.stored).toHaveLength(2)
    expect(server.posts).toBe(1)

    // Une synchro de plus n'envoie rien
    await queue.sync()
    expect(server.posts).toBe(1)
    expect(await queue.events()).toHaveLength(2)
  })

  it('réponse perdue : le lot reste en file, le renvoi ne crée aucun doublon', async () => {
    const queue = await openQueue()
    const event = await queue.record('word_said', word('breakfast'))
    server.loseNextResponse = true
    await queue.sync()

    // Le serveur l'a stocké, mais l'appareil ne le sait pas : l'événement reste en file
    expect(server.ids()).toEqual([event.id])
    expect(await queue.pendingCount()).toBe(1)
    expect(queue.status).toBe('offline')

    await queue.sync()
    expect(server.ids()).toEqual([event.id])
    expect(await queue.pendingCount()).toBe(0)
    expect(await queue.events()).toHaveLength(1)
  })

  it("échec réseau au milieu d'un envoi : les lots acceptés sortent, le reste attend", async () => {
    const queue = await openQueue({ batchSize: 2 })
    for (const id of ['a', 'b', 'c', 'd', 'e']) await queue.record('word_said', word(id))
    server.failPosts.add(2)
    await queue.sync()

    expect(server.stored).toHaveLength(2)
    expect(await queue.pendingCount()).toBe(3)

    await queue.sync()
    expect(server.stored).toHaveLength(5)
    expect(new Set(server.ids()).size).toBe(5)
    expect(await queue.pendingCount()).toBe(0)
  })

  it('reprend après un échec avec un délai qui double', async () => {
    // setImmediate reste réel : fake-indexeddb s'en sert pour ses transactions
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    const queue = await openQueue({ retryBase: 1_000, interval: 3_600_000 })
    server.offline = true
    await queue.record('word_said', word('breakfast'))
    queue.start()
    await queue.whenIdle()
    expect(server.posts).toBe(1)
    expect(queue.status).toBe('offline')

    vi.advanceTimersByTime(1_000)
    await queue.whenIdle()
    expect(server.posts).toBe(2)
    // Deuxième échec : 2 s avant la suivante
    vi.advanceTimersByTime(1_500)
    await queue.whenIdle()
    expect(server.posts).toBe(2)
    server.offline = false
    vi.advanceTimersByTime(500)
    await queue.whenIdle()
    expect(server.posts).toBe(3)
    expect(queue.status).toBe('idle')
    expect(queue.nextRetryAt).toBeNull()
    expect(await queue.pendingCount()).toBe(0)
  })

  it('deux appareils : chacun récupère les événements de l’autre, sans doublon', async () => {
    const phone = await openQueue()
    await phone.record('word_said', word('breakfast'))
    await phone.record('word_said', word('room'))
    await phone.sync()

    newDevice()
    const tablet = await openQueue({ pageSize: 1 })
    await tablet.record('quiz_completed', { themeId: 'travel', quizId: 'q1', correct: 3, total: 4 })
    await tablet.sync()
    await phone.sync()

    const ids = server.ids().sort()
    expect((await phone.events()).map((e) => e.id).sort()).toEqual(ids)
    expect((await tablet.events()).map((e) => e.id).sort()).toEqual(ids)
    expect(ids).toHaveLength(3)

    // Rien de neuf : relire depuis le curseur ne change rien
    await tablet.sync()
    expect(await tablet.events()).toHaveLength(3)
  })

  it('le curseur survit à la fermeture de l’appareil', async () => {
    const queue = await openQueue()
    await queue.record('word_said', word('breakfast'))
    await queue.sync()
    await queue.close()

    const list = vi.fn(server.transport().list)
    const reopened = await openQueue({ transport: { ...server.transport(), list } })
    await reopened.sync()
    expect(list).toHaveBeenCalledWith(1, expect.any(Number))
  })

  it('un événement refusé sort de la file et du journal', async () => {
    server.rejectTypes.add('reward_claimed')
    const queue = await openQueue()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await queue.record('reward_claimed', { rewardId: 'resto' })
    const kept = await queue.record('word_said', word('breakfast'))
    await queue.sync()

    expect(await queue.pendingCount()).toBe(0)
    expect((await queue.events()).map((e) => e.id)).toEqual([kept.id])
  })

  it('un lot mal formé (422) ne bloque pas la file : seul le fautif est écarté', async () => {
    const queue = await openQueue()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const a = await queue.record('word_said', word('a'))
    const bad = await queue.record('word_said', word('bad'))
    const c = await queue.record('word_said', word('c'))
    server.malformedIds.add(bad.id)
    await queue.sync()

    expect(server.ids().sort()).toEqual([a.id, c.id].sort())
    expect(await queue.pendingCount()).toBe(0)
    expect(queue.status).toBe('idle')
  })

  it('un fautif dans un lot de 500 se trouve en une vingtaine d’envois', async () => {
    const queue = await openQueue()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const events = await Promise.all(
      Array.from({ length: 500 }, (_, i) => queue.record('word_said', word(`w${i}`))),
    )
    server.malformedIds.add(events[317]!.id)
    await queue.sync()

    expect(server.stored).toHaveLength(499)
    expect(await queue.pendingCount()).toBe(0)
    expect(server.posts).toBeLessThanOrEqual(20)
  })

  it('un 429 ne vide ni la file ni le journal, et attend Retry-After', async () => {
    let clock = Date.parse('2026-12-27T10:00:00Z')
    const queue = await openQueue({ now: () => new Date(clock), batchSize: 1 })
    for (const id of ['a', 'b', 'c']) await queue.record('word_said', word(id))
    server.allowance = 1
    await queue.sync()

    expect(queue.status).toBe('error')
    expect(await queue.pendingCount()).toBe(2)
    expect(await queue.events()).toHaveLength(3)
    expect(server.posts).toBe(2)

    // Avant l'échéance, une nouvelle action se range sans solliciter le serveur
    server.allowance = Infinity
    clock += 29_000
    await queue.record('word_said', word('d'))
    await queue.sync()
    expect(server.posts).toBe(2)
    expect(await queue.pendingCount()).toBe(3)

    clock += 1_000
    await queue.sync()
    expect(queue.status).toBe('idle')
    expect(await queue.pendingCount()).toBe(0)
    expect(server.stored).toHaveLength(4)
  })

  it('après un 429, la reprise part toute seule au bout de Retry-After', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
    })
    const queue = await openQueue({ interval: 3_600_000 })
    await queue.record('word_said', word('a'))
    server.allowance = 0
    queue.start()
    await queue.whenIdle()
    expect(queue.nextRetryAt!.getTime() - Date.now()).toBe(30_000)

    server.allowance = Infinity
    vi.advanceTimersByTime(29_000)
    await queue.whenIdle()
    expect(await queue.pendingCount()).toBe(1)
    vi.advanceTimersByTime(1_000)
    await queue.whenIdle()
    expect(await queue.pendingCount()).toBe(0)
    expect(queue.status).toBe('idle')
  })

  it('des semaines hors ligne passent malgré la limite de rythme, sans rien perdre', async () => {
    let clock = Date.parse('2026-12-27T10:00:00Z')
    const queue = await openQueue({ now: () => new Date(clock), batchSize: 10 })
    for (let i = 0; i < 95; i += 1) await queue.record('word_said', word(`w${i}`))
    for (let minute = 0; minute < 4; minute += 1) {
      server.allowance = 3
      await queue.sync()
      expect(server.stored.length + (await queue.pendingCount())).toBe(95)
      clock += 60_000
    }
    expect(server.stored).toHaveLength(95)
    expect(queue.status).toBe('idle')
  })

  it('une pause finie pendant la récupération ne fait pas croire la file vide', async () => {
    let clock = Date.parse('2026-12-27T10:00:00Z')
    const transport = server.transport()
    const queue = await openQueue({
      now: () => new Date(clock),
      transport: {
        ...transport,
        list: (after, limit) => {
          clock += 40_000
          return transport.list(after, limit)
        },
      },
    })
    await queue.record('word_said', word('a'))
    server.allowance = 0
    await queue.sync()
    expect(queue.status).toBe('error')
    expect(queue.lastSyncedAt).toBeNull()
    expect(await queue.pendingCount()).toBe(1)
  })

  it('un journal plein (507) garde tout, continue à recevoir et reprend plus tard', async () => {
    let clock = Date.parse('2026-12-27T10:00:00Z')
    const queue = await openQueue({ now: () => new Date(clock) })
    const other = { ...(await queue.record('word_said', word('a'))), id: 'autre-appareil' }
    await queue.record('word_said', word('b'))
    server.stored.push({ ...other, seq: 1 } as never)
    server.full = true
    await queue.sync()

    expect(queue.status).toBe('full')
    expect(await queue.pendingCount()).toBe(2)
    // Les deux actions de l'appareil, et celle de l'autre appareil, bien récupérée
    expect(await queue.events()).toHaveLength(3)

    // L'envoi est arrêté : une action de plus n'appelle pas le serveur
    await queue.record('word_said', word('c'))
    await queue.sync()
    expect(server.posts).toBe(1)
    expect(queue.status).toBe('full')

    // La limite est relevée : tout part à la reprise suivante
    server.full = false
    clock += 300_000
    await queue.sync()
    expect(queue.status).toBe('idle')
    expect(await queue.pendingCount()).toBe(0)
    expect(server.posts).toBe(2)
  })

  it('un mot mis au carnet sur un appareil est dans celui de l’autre, retrait compris', async () => {
    const star = { themeId: 'dictionary', wordId: 'dico-house' }
    const phone = await openQueue()
    await phone.record('notebook_added', star)
    await phone.sync()

    newDevice()
    const tablet = await openQueue()
    await tablet.sync()
    const notebook = async (queue: EventQueue) =>
      computeState(await queue.events(), PROFILE, [], '2026-12-27').notebook
    expect(await notebook(tablet)).toEqual(['dictionary/dico-house'])

    await tablet.record('notebook_removed', star)
    await tablet.sync()
    await phone.sync()
    expect(await notebook(phone)).toEqual([])
  })

  it('prévient les abonnés quand le journal change', async () => {
    const queue = await openQueue()
    const listener = vi.fn()
    queue.onChange(listener)
    await queue.record('session_completed', {})
    expect(listener).toHaveBeenCalled()
  })
})
