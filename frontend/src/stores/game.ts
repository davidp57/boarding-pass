// État du jeu : recalculé par `computeState` depuis le journal, le profil et le catalogue
// (voir docs/architecture.md, « Journal d'événements »). Ce store ne contient aucune règle :
// il relit le journal quand il change et passe le tout à la fonction pure.

import { computed, onScopeDispose, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'

import type { EventType, GameEvent, PayloadByType } from '@/core/events'
import { computeState, dayOf, type GameState } from '@/core/state'
import { themes } from '@/content/themes'
import { EventQueue, type EventQueueOptions, type SyncStatus } from '@/services/sync'

import { useAuthStore } from './auth'
import { useProfileStore } from './profile'

/** Période de vérification du changement de jour. */
const CLOCK_TICK = 60_000

export const useGameStore = defineStore('game', () => {
  const auth = useAuthStore()
  const profileStore = useProfileStore()

  const queue = shallowRef<EventQueue | null>(null)
  const events = shallowRef<readonly GameEvent[]>([])
  /**
   * Le journal local s'ouvre, et n'a pas encore été lu. Le profil s'ouvre en parallèle et peut
   * arriver avant : sans cette attente, l'état se calculerait sur un journal vide, et un écran y
   * tirerait ses mots.
   */
  const opening = ref(false)
  /** Actions faites sur l'appareil, pas encore acceptées par le serveur. */
  const pendingCount = ref(0)
  const syncStatus = ref<SyncStatus>('idle')
  const now = ref(Date.now())

  let unsubscribe: (() => void) | null = null
  let clock: ReturnType<typeof setInterval> | null = null
  // Les relectures se chevauchent : une plus ancienne qui finit après une plus récente ne doit
  // pas l'écraser, mais chacune s'applique dès qu'elle finit, sans attendre les suivantes
  let started = 0
  let applied = 0

  /** Jour courant dans le fuseau du profil ; ne change qu'à minuit, pas à chaque minute. */
  const today = computed(() => {
    const profile = profileStore.profile
    return profile ? dayOf(now.value, profile.timezone) : null
  })

  const state = computed<GameState | null>(() => {
    const profile = profileStore.profile
    const account = auth.account
    if (opening.value || !profile || !account || today.value === null) return null
    return computeState(events.value, { ...profile, id: String(account.id) }, themes, today.value)
  })

  async function reload(): Promise<void> {
    const current = queue.value
    if (!current) return
    const mine = ++started
    const [all, pending] = await Promise.all([current.events(), current.pendingCount()])
    if (mine < applied || queue.value !== current) return
    applied = mine
    events.value = all
    pendingCount.value = pending
    syncStatus.value = current.status
  }

  // Numéro d'ouverture : une fermeture pendant `open` (401 pendant le démarrage) l'invalide
  let session = 0

  /** Ouvre le journal du compte (`dbName` : sa base locale) et lance sa synchro. */
  async function open(dbName: string, options: EventQueueOptions = {}): Promise<void> {
    // `close` incrémente `session` avant sa première attente : le numéro se lit juste après
    const closing = close()
    const mine = session
    opening.value = true
    try {
      await closing
      const opened = await EventQueue.open(dbName, options)
      if (mine !== session) {
        // Fermé pendant l'ouverture : on ne relance pas une session qui n'existe plus
        await opened.close()
        return
      }
      queue.value = opened
      unsubscribe = opened.onChange(() => void reload())
      await reload()
    } finally {
      if (mine === session) opening.value = false
    }
    if (mine !== session) return
    queue.value?.start()
    clock = setInterval(() => (now.value = Date.now()), CLOCK_TICK)
  }

  async function close(): Promise<void> {
    session += 1
    unsubscribe?.()
    unsubscribe = null
    if (clock !== null) clearInterval(clock)
    clock = null
    const current = queue.value
    queue.value = null
    opening.value = false
    events.value = []
    pendingCount.value = 0
    syncStatus.value = 'idle'
    await current?.close()
  }

  /** Enregistre une action de l'apprenant ; l'état se recalcule dès qu'elle est écrite. */
  async function record<T extends EventType>(type: T, payload: PayloadByType[T]): Promise<void> {
    if (!queue.value) throw new Error('Journal fermé : pas de session ouverte')
    await queue.value.record(type, payload)
    await reload()
  }

  /** Force une synchro (bouton « réessayer »). */
  async function sync(): Promise<void> {
    await queue.value?.sync()
    await reload()
  }

  onScopeDispose(() => void close())

  return { events, pendingCount, syncStatus, today, state, open, close, record, sync }
})
