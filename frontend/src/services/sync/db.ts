// Base IndexedDB d'un compte : une base par compte, pour que deux personnes qui partagent un
// appareil ne mélangent jamais leurs journaux. `prepareAccountDb` (accountDb.ts) dit laquelle.

import { openDB, type DBSchema, type IDBPDatabase } from 'idb'

import type { GameEvent } from '@/core/events'

export interface UserDbSchema extends DBSchema {
  /** Tout le journal connu de l'appareil : ses événements et ceux des autres appareils. */
  events: { key: string; value: GameEvent }
  /** Événements de l'appareil que le serveur n'a pas encore acceptés. */
  outbox: { key: string; value: GameEvent }
  /** Curseur de récupération (`cursor`), profil en cache (`profile`). */
  meta: { key: string; value: unknown }
}

export type UserDb = IDBPDatabase<UserDbSchema>

const DB_VERSION = 1

export function accountDbName(publicId: string): string {
  return `boarding-pass-account-${publicId}`
}

/** Nom d'avant `publicId` : sert encore face à un serveur qui n'en donne pas. */
export function legacyDbName(userId: number): string {
  return `boarding-pass-user-${userId}`
}

export function openUserDb(name: string): Promise<UserDb> {
  return openDB<UserDbSchema>(name, DB_VERSION, {
    upgrade(db) {
      db.createObjectStore('events', { keyPath: 'id' })
      db.createObjectStore('outbox', { keyPath: 'id' })
      db.createObjectStore('meta')
    },
  })
}
