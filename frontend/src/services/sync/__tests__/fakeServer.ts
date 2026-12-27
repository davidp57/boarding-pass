// Faux serveur du journal, en mémoire, qui suit le contrat de docs/api.md :
// un `id` déjà reçu est ignoré, `seq` croît à chaque événement stocké, lecture par curseur.

import type { GameEvent } from '@/core/events'
import { ApiError, NetworkError, type EventsPage, type StoredEvent } from '@/services/api'
import type { SyncTransport } from '@/services/sync'

export class FakeServer {
  readonly stored: StoredEvent[] = []
  /** Nombre d'appels `post` reçus, réussis ou non. */
  posts = 0
  /** Le prochain `post` échoue après avoir stocké le lot : la réponse se perd en route. */
  loseNextResponse = false
  /** Réseau coupé : tout appel échoue. */
  offline = false
  /** Les `post` dont le rang (à partir de 1) figure ici échouent sans rien stocker. */
  failPosts = new Set<number>()
  /** Types que le serveur refuse, comme un type hors MVP. */
  rejectTypes = new Set<string>()
  /** Identifiants qui rendent tout le lot invalide (422). */
  malformedIds = new Set<string>()

  /** Le journal du compte est plein : tout envoi répond 507. */
  full = false
  /** Nombre d'envois encore permis avant un 429 (`Retry-After` de 30 s) ; sans limite par défaut. */
  allowance = Infinity

  private seq = 0

  /** Un appareil : chacun a son transport, mais tous parlent au même compte. */
  transport(): SyncTransport {
    return {
      post: async (events) => this.post(events),
      list: async (after, limit) => this.list(after, limit),
    }
  }

  ids(): string[] {
    return this.stored.map((e) => e.id)
  }

  private post(events: readonly GameEvent[]) {
    this.posts += 1
    if (this.offline || this.failPosts.has(this.posts)) throw new NetworkError('coupé')
    if (this.allowance <= 0) throw new ApiError(429, 'trop de requêtes', 30)
    this.allowance -= 1
    if (this.full) throw new ApiError(507, 'journal plein')
    if (events.some((e) => this.malformedIds.has(e.id))) throw new ApiError(422, 'lot mal formé')
    const accepted: string[] = []
    const rejected: { id: string; reason: string }[] = []
    for (const event of events) {
      if (this.rejectTypes.has(event.type)) {
        rejected.push({ id: event.id, reason: 'type inconnu' })
        continue
      }
      if (!this.stored.some((e) => e.id === event.id)) {
        this.seq += 1
        this.stored.push({ ...event, seq: this.seq } as StoredEvent)
      }
      accepted.push(event.id)
    }
    if (this.loseNextResponse) {
      this.loseNextResponse = false
      throw new NetworkError('réponse perdue')
    }
    return { accepted, rejected }
  }

  private list(after: number, limit: number): EventsPage {
    if (this.offline) throw new NetworkError('coupé')
    const newer = this.stored.filter((e) => e.seq > after)
    const events = newer.slice(0, limit)
    return {
      events,
      nextAfter: events[events.length - 1]?.seq ?? after,
      hasMore: newer.length > limit,
    }
  }
}
