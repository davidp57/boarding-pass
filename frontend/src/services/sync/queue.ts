// File d'événements hors ligne (voir docs/architecture.md, « Journal d'événements »).
//
// Chaque action de l'apprenant est écrite dans IndexedDB, dans le journal (`events`) et dans la
// file d'envoi (`outbox`), avant tout appel réseau : rien ne se perd si l'appareil est hors ligne
// ou se ferme. Une synchro envoie la file par lots, puis récupère les événements des autres
// appareils depuis le dernier curseur. Un événement ne quitte la file que quand le serveur l'a
// accepté (ou refusé définitivement) ; renvoyer un lot est sans risque, le serveur ignore les
// `id` qu'il a déjà.

import type { EventType, GameEvent, PayloadByType } from '@/core/events'
import {
  ApiError,
  MAX_EVENTS_PER_BATCH,
  NetworkError,
  eventsApi,
  type EventsPage,
  type PostEventsResponse,
} from '@/services/api'

import { openUserDb, type UserDb } from './db'
import { localIsoTimestamp, uuidv4 } from './ids'

/**
 * - `idle` : dernière synchro réussie ;
 * - `syncing` : synchro en cours ;
 * - `offline` : pas de réseau, on réessaie au retour du réseau et avec un délai croissant ;
 * - `error` : le serveur a répondu une erreur, on réessaie avec un délai croissant ;
 * - `full` : le serveur ne prend plus rien, le journal du compte est plein (507) ; tout reste sur
 *   l'appareil, et un envoi se retente de loin en loin, au cas où la limite aurait été relevée ;
 * - `signed-out` : session perdue (401), plus rien ne part avant une nouvelle connexion.
 */
export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error' | 'full' | 'signed-out'

export interface SyncTransport {
  post(events: readonly GameEvent[]): Promise<PostEventsResponse>
  list(after: number, limit: number): Promise<EventsPage>
}

export interface EventQueueOptions {
  transport?: SyncTransport
  /** Événements par `POST /events` (500 au plus côté serveur). */
  batchSize?: number
  /** Événements par page de récupération. */
  pageSize?: number
  /** Période de la synchro de fond, en millisecondes. */
  interval?: number
  /** Délai avant la première reprise après un échec, doublé à chaque échec jusqu'à `retryMax`. */
  retryBase?: number
  retryMax?: number
  /** Tirage dans [0, 1) pour étaler les reprises ; injecté par les tests. */
  random?: () => number
  isOnline?: () => boolean
  now?: () => Date
}

const DEFAULTS = {
  batchSize: MAX_EVENTS_PER_BATCH,
  pageSize: MAX_EVENTS_PER_BATCH,
  interval: 60_000,
  retryBase: 2_000,
  retryMax: 300_000,
}

/** Envois suspendus par le serveur : trop de requêtes (429) ou journal plein (507). */
interface SendPause {
  until: number
  status: 'error' | 'full'
}

const CURSOR_KEY = 'cursor'

function byTimestamp(a: GameEvent, b: GameEvent): number {
  return Date.parse(a.ts) - Date.parse(b.ts) || a.id.localeCompare(b.id)
}

export class EventQueue {
  status: SyncStatus = 'idle'
  lastSyncedAt: Date | null = null
  /** Prochaine reprise programmée après un échec, ou `null`. */
  nextRetryAt: Date | null = null

  private readonly transport: SyncTransport
  private readonly options: typeof DEFAULTS
  private readonly random: () => number
  private readonly isOnline: () => boolean
  private readonly now: () => Date
  private readonly listeners = new Set<() => void>()

  private running: Promise<void> | null = null
  private again = false
  private failures = 0
  private pause: SendPause | null = null
  private started = false
  private closed = false
  private retryTimer: ReturnType<typeof setTimeout> | null = null
  private intervalTimer: ReturnType<typeof setInterval> | null = null

  private constructor(
    private readonly db: UserDb,
    options: EventQueueOptions,
  ) {
    this.transport = options.transport ?? eventsApi
    this.options = {
      batchSize: options.batchSize ?? DEFAULTS.batchSize,
      pageSize: options.pageSize ?? DEFAULTS.pageSize,
      interval: options.interval ?? DEFAULTS.interval,
      retryBase: options.retryBase ?? DEFAULTS.retryBase,
      retryMax: options.retryMax ?? DEFAULTS.retryMax,
    }
    this.random = options.random ?? Math.random
    this.isOnline = options.isOnline ?? (() => typeof navigator === 'undefined' || navigator.onLine)
    this.now = options.now ?? (() => new Date())
  }

  /** `dbName` : base du compte, donnée par `prepareAccountDb`. */
  static async open(dbName: string, options: EventQueueOptions = {}): Promise<EventQueue> {
    return new EventQueue(await openUserDb(dbName), options)
  }

  /** Prévient à chaque changement du journal, de la file ou du statut. Renvoie de quoi se désabonner. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Tout le journal connu de l'appareil, dans l'ordre de la base (`computeState` le trie). */
  events(): Promise<GameEvent[]> {
    return this.db.getAll('events')
  }

  /** Nombre d'actions pas encore acceptées par le serveur. */
  pendingCount(): Promise<number> {
    return this.db.count('outbox')
  }

  /** Crée un événement, l'écrit dans le journal et la file, puis lance une synchro si démarrée. */
  async record<T extends EventType>(type: T, payload: PayloadByType[T]): Promise<GameEvent> {
    const event = { id: uuidv4(), ts: localIsoTimestamp(this.now()), type, payload } as GameEvent
    const tx = this.db.transaction(['events', 'outbox'], 'readwrite')
    await Promise.all([
      tx.objectStore('events').put(event),
      tx.objectStore('outbox').put(event),
      tx.done,
    ])
    this.emit()
    if (this.started) void this.sync()
    return event
  }

  /**
   * Envoie la file puis récupère les événements des autres appareils. Une seule synchro à la
   * fois : un appel pendant une synchro en programme une autre juste après, et la promesse
   * renvoyée attend les deux. Ne rejette jamais : l'issue se lit dans `status`.
   */
  sync(): Promise<void> {
    if (this.closed) return Promise.resolve()
    if (this.running) {
      this.again = true
      return this.running
    }
    this.running = this.loop().finally(() => {
      this.running = null
    })
    return this.running
  }

  /** Attend la fin de la synchro en cours, s'il y en a une. */
  async whenIdle(): Promise<void> {
    await this.running
  }

  /** Synchro au démarrage, au retour du réseau, au retour au premier plan et périodiquement. */
  start(): void {
    if (this.started || this.closed) return
    this.started = true
    window.addEventListener('online', this.handleOnline)
    document.addEventListener('visibilitychange', this.handleVisibility)
    this.intervalTimer = setInterval(() => void this.sync(), this.options.interval)
    void this.sync()
  }

  stop(): void {
    if (!this.started) return
    this.started = false
    window.removeEventListener('online', this.handleOnline)
    document.removeEventListener('visibilitychange', this.handleVisibility)
    if (this.intervalTimer !== null) clearInterval(this.intervalTimer)
    this.intervalTimer = null
    this.clearRetry()
  }

  /** Arrête la synchro, attend celle en cours et ferme la base. La file reste sur l'appareil. */
  async close(): Promise<void> {
    this.stop()
    this.closed = true
    await this.running
    this.listeners.clear()
    this.db.close()
  }

  private readonly handleOnline = (): void => {
    // Le réseau revient : inutile d'attendre la fin du délai de reprise
    this.failures = 0
    this.clearRetry()
    void this.sync()
  }

  private readonly handleVisibility = (): void => {
    if (document.visibilityState === 'visible') void this.sync()
  }

  private async loop(): Promise<void> {
    do {
      this.again = false
      await this.runOnce()
    } while (this.again && !this.closed && this.status !== 'signed-out')
  }

  private async runOnce(): Promise<void> {
    if (!this.isOnline()) {
      this.setStatus('offline')
      return
    }
    // Envois suspendus : la récupération continue, et le statut ne clignote pas à chaque action
    if (!this.sendPause()) this.setStatus('syncing')
    try {
      if (!this.sendPause()) await this.flush()
      // Lue avant la récupération, qui peut durer plus longtemps qu'elle : la file n'est pas vide
      const pause = this.sendPause()
      await this.pull()
      this.failures = 0
      this.clearRetry()
      if (pause) {
        this.setStatus(pause.status)
        this.scheduleRetry(Math.max(0, pause.until - this.now().getTime()))
        return
      }
      this.lastSyncedAt = this.now()
      this.setStatus('idle')
    } catch (error) {
      if (error instanceof ApiError && error.unauthorized) {
        // Le client API a déjà renvoyé vers la connexion ; la file attend la prochaine session
        this.stop()
        this.setStatus('signed-out')
        return
      }
      if (!(error instanceof NetworkError || error instanceof ApiError)) {
        console.error('Synchro du journal en échec', error)
      }
      this.failures += 1
      this.setStatus(error instanceof NetworkError ? 'offline' : 'error')
      const retryAfter = error instanceof ApiError ? (error.retryAfter ?? 0) * 1000 : 0
      this.scheduleRetry(Math.max(this.backoff(), Math.min(retryAfter, this.options.retryMax)))
    }
  }

  /** Suspension des envois encore valable, ou `null`. */
  private sendPause(): SendPause | null {
    if (!this.pause) return null
    const left = this.pause.until - this.now().getTime()
    // Plus longue que le maximum : l'horloge de l'appareil a reculé, la pause ne veut plus rien dire
    if (left <= 0 || left > this.options.retryMax) this.pause = null
    return this.pause
  }

  /** Suspend les envois sur un 429 ou un 507, sans rien retirer de l'appareil. */
  private pauseFor(error: unknown): boolean {
    if (!(error instanceof ApiError) || (error.status !== 429 && error.status !== 507)) return false
    const full = error.status === 507
    const asked = error.retryAfter === null ? this.backoff(1) : Math.max(error.retryAfter * 1000, 1)
    this.pause = {
      until:
        this.now().getTime() +
        (full ? this.options.retryMax : Math.min(asked, this.options.retryMax)),
      status: full ? 'full' : 'error',
    }
    return true
  }

  /** Envoie la file par lots, du plus ancien au plus récent, jusqu'à la vider ou à une pause. */
  private async flush(): Promise<void> {
    for (;;) {
      const pending = (await this.db.getAll('outbox')).sort(byTimestamp)
      if (pending.length === 0) return
      let removed: number
      try {
        removed = await this.send(pending.slice(0, this.options.batchSize))
      } catch (error) {
        if (this.pauseFor(error)) return
        throw error
      }
      // Le serveur n'a statué sur aucun événement du lot : on n'insiste pas dans ce passage
      if (removed === 0) return
    }
  }

  /** Envoie un lot ; renvoie le nombre d'événements sortis de la file. */
  private async send(batch: GameEvent[]): Promise<number> {
    let response: PostEventsResponse
    try {
      response = await this.transport.post(batch)
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 422) throw error
      // Lot mal formé, refusé en entier : on isole le fautif pour ne pas bloquer la file. Par
      // moitiés : une vingtaine d'envois pour un lot de 500, sous la limite de rythme du serveur
      if (batch.length > 1) {
        const middle = Math.ceil(batch.length / 2)
        return (await this.send(batch.slice(0, middle))) + (await this.send(batch.slice(middle)))
      }
      console.error('Événement refusé par le serveur, retiré du journal', batch[0], error.detail)
      return this.forget([], [batch[0]!.id])
    }
    for (const { id, reason } of response.rejected) {
      console.error(`Événement ${id} refusé par le serveur (${reason}), retiré du journal`)
    }
    return this.forget(
      response.accepted,
      response.rejected.map((r) => r.id),
    )
  }

  /**
   * Sort de la file les événements acceptés ou refusés. Un refusé quitte aussi le journal : le
   * serveur ne le redistribuera jamais, il ne doit donc compter sur aucun appareil.
   */
  private async forget(accepted: readonly string[], rejected: readonly string[]): Promise<number> {
    if (accepted.length === 0 && rejected.length === 0) return 0
    const tx = this.db.transaction(['events', 'outbox'], 'readwrite')
    const outbox = tx.objectStore('outbox')
    const events = tx.objectStore('events')
    let removed = 0
    for (const id of [...accepted, ...rejected]) {
      if (await outbox.getKey(id)) {
        removed += 1
        await outbox.delete(id)
      }
    }
    for (const id of rejected) await events.delete(id)
    await tx.done
    this.emit()
    return removed
  }

  /** Récupère depuis le curseur ce que le serveur a reçu, de cet appareil ou des autres. */
  private async pull(): Promise<void> {
    let after = ((await this.db.get('meta', CURSOR_KEY)) as number | undefined) ?? 0
    let changed = false
    for (;;) {
      const page = await this.transport.list(after, this.options.pageSize)
      const tx = this.db.transaction(['events', 'meta'], 'readwrite')
      const events = tx.objectStore('events')
      // `put` par `id` : un événement déjà connu (le nôtre, ou une page relue) est remplacé, pas doublé
      for (const { seq: _seq, ...event } of page.events) await events.put(event as GameEvent)
      await tx.objectStore('meta').put(page.nextAfter, CURSOR_KEY)
      await tx.done
      if (page.events.length > 0) changed = true
      after = page.nextAfter
      if (!page.hasMore) break
    }
    if (changed) this.emit()
  }

  /** Délai de reprise, doublé à chaque échec. */
  private backoff(failures = this.failures): number {
    const exponential = this.options.retryBase * 2 ** (failures - 1)
    // Étalé entre la moitié et le délai plein : les appareils ne reviennent pas tous ensemble
    return Math.min(this.options.retryMax, exponential) * (0.5 + this.random() / 2)
  }

  private scheduleRetry(delay: number): void {
    if (!this.started) return
    this.clearRetry()
    this.nextRetryAt = new Date(this.now().getTime() + delay)
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null
      this.nextRetryAt = null
      void this.sync()
    }, delay)
  }

  private clearRetry(): void {
    if (this.retryTimer !== null) clearTimeout(this.retryTimer)
    this.retryTimer = null
    this.nextRetryAt = null
  }

  private setStatus(status: SyncStatus): void {
    if (this.status === status) return
    this.status = status
    this.emit()
  }

  private emit(): void {
    for (const listener of this.listeners) listener()
  }
}
