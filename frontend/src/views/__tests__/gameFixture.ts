// États de jeu simulés pour les tests d'écrans : un vrai journal passé à `computeState` par le
// store `game`, sans IndexedDB ni réseau. L'horloge est figée au 20 décembre 2026, midi à Paris.

import { mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { vi } from 'vitest'
import type { Component } from 'vue'

import '@/content/__tests__/loaded'
import type { EventType, GameEvent, PayloadByType } from '@/core/events'
import type { Profile } from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import { useGameStore } from '@/stores/game'
import { useProfileStore } from '@/stores/profile'

export const TODAY = '2026-12-20'
export const TRAVEL = 'travel-airport-hotel'

export const baseProfile: Profile = {
  displayName: 'you',
  timezone: 'Europe/Paris',
  level: 'beginner',
  activeThemes: [],
  voice: 'en-US',
  slowSpeech: false,
  genre: 'neutre',
  soundsEnabled: false,
  pronunciation: 'auto',
  rewards: [],
  updatedAt: '1970-01-01T00:00:00Z',
}

let counter = 0

/**
 * `localStorage` en mémoire : Node 26 expose le sien (vide sans `--localstorage-file`), qui
 * masque celui de jsdom. À poser dans un `beforeEach` avec `vi.stubGlobal`.
 */
export function memoryStorage(): Storage {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, String(value)),
  }
}

/** Événement du journal, daté à midi (heure de Paris) du jour donné. */
export function event<T extends EventType>(day: string, type: T, payload: PayloadByType[T]) {
  counter += 1
  const id = `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`
  return { id, ts: `${day}T12:00:${String(counter % 60).padStart(2, '0')}+01:00`, type, payload }
}

/** Un mot dit juste. */
export const said = (day: string, wordId: string, themeId = TRAVEL) =>
  event(day, 'word_said', { themeId, wordId, ok: true })

/** Prépare les stores : compte `you`, profil, journal. */
export function setupGame(profile: Partial<Profile> = {}, events: object[] = []) {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(`${TODAY}T12:00:00+01:00`))
  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore().account = { id: 7, username: 'you', role: 'learner', createdAt: '' }
  const profileStore = useProfileStore()
  profileStore.profile = { ...baseProfile, ...profile }
  const game = useGameStore()
  game.events = events as GameEvent[]
  return { pinia, game, profileStore }
}

export function mountScreen(component: Component, pinia: ReturnType<typeof createPinia>) {
  return mount(component, {
    attachTo: document.body,
    global: { plugins: [pinia], stubs: { RouterLink: RouterLinkStub } },
  })
}
