import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { nextTick, watch } from 'vue'

import type { Profile } from '@/services/api'
import { EventQueue } from '@/services/sync'
import { FakeServer } from '@/services/sync/__tests__/fakeServer'

import { useAuthStore } from '../auth'
import { useGameStore } from '../game'
import { useProfileStore } from '../profile'

const DB_NAME = 'boarding-pass-account-test'
const THEME = 'diablo4-coop'
const said = (wordId: string) => ({ themeId: THEME, wordId, ok: true })

const profile: Profile = {
  displayName: '',
  timezone: 'Europe/Paris',
  level: 'beginner',
  activeThemes: [THEME],
  voice: 'en-US',
  slowSpeech: false,
  genre: 'neutre',
  soundsEnabled: true,
  pronunciation: 'auto',
  rewards: [],
  updatedAt: '1970-01-01T00:00:00Z',
}

let server: FakeServer

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  setActivePinia(createPinia())
  server = new FakeServer()
  useAuthStore().account = { id: 1, username: 'pilot', role: 'learner', createdAt: '' }
  useProfileStore().profile = { ...profile }
})

afterEach(async () => {
  await useGameStore().close()
})

describe('game store', () => {
  it('se recalcule quand une action est enregistrée', async () => {
    const game = useGameStore()
    await game.open(DB_NAME, { transport: server.transport() })
    expect(game.state?.xp.total).toBe(0)

    await game.record('word_said', said('loot'))
    expect(game.state?.xp.total).toBeGreaterThan(0)
    expect(game.state?.words[`${THEME}/loot`]).toBeDefined()
  })

  it('se recalcule quand le profil change', async () => {
    const game = useGameStore()
    await game.open(DB_NAME, { transport: server.transport() })
    await game.record('word_said', said('loot'))
    expect(game.state?.missions.some((m) => m.themeId === THEME)).toBe(true)

    useProfileStore().profile = { ...profile, activeThemes: [] }
    expect(game.state?.missions.some((m) => m.themeId === THEME)).toBe(false)
  })

  it('compte les actions en attente puis intègre celles des autres appareils', async () => {
    const game = useGameStore()
    await game.open(DB_NAME, { transport: server.transport(), isOnline: () => false })
    await game.record('word_said', said('loot'))
    await game.sync()
    expect(game.pendingCount).toBe(1)
    expect(game.syncStatus).toBe('offline')

    // Un autre appareil du même compte envoie une action
    const devices = globalThis.indexedDB
    globalThis.indexedDB = new IDBFactory()
    const other = await EventQueue.open(DB_NAME, { transport: server.transport() })
    await other.record('word_said', said('dungeon'))
    await other.sync()
    await other.close()
    globalThis.indexedDB = devices
    const xpBefore = game.state!.xp.total

    await game.close()
    await game.open(DB_NAME, { transport: server.transport() })
    await game.sync()

    expect(game.pendingCount).toBe(0)
    expect(game.syncStatus).toBe('idle')
    expect(game.events).toHaveLength(2)
    expect(game.state!.xp.total).toBeGreaterThan(xpBefore)
    expect(server.stored).toHaveLength(2)
  })

  it('une fermeture pendant l’ouverture (401 au démarrage) ne laisse aucun journal ouvert', async () => {
    const game = useGameStore()
    const opening = game.open(DB_NAME, { transport: server.transport() })
    await game.close()
    await opening

    await expect(game.record('session_completed', {})).rejects.toThrow('Journal fermé')
    expect(server.posts).toBe(0)
  })

  it('pas d’état tant que le journal s’ouvre, même si le profil est déjà là', async () => {
    const game = useGameStore()
    await game.open(DB_NAME, { transport: server.transport() })
    await game.record('word_said', said('loot'))
    await game.close()

    const seen: (boolean | undefined)[] = []
    const stop = watch(
      () => game.state,
      (state) => state && seen.push(`${THEME}/loot` in state.words),
    )
    const opening = game.open(DB_NAME, { transport: server.transport() })
    expect(game.state).toBeNull()
    await opening
    await nextTick()
    stop()
    // Le premier état montré connaît déjà le mot dit
    expect(seen[0]).toBe(true)
  })

  it('sans profil ni compte, pas d’état', () => {
    useProfileStore().profile = null
    expect(useGameStore().state).toBeNull()
  })
})
