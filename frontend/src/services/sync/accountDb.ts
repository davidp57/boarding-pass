// Quelle base locale ouvrir pour un compte, et reprise de l'ancienne (TEC-019).
//
// La base porte l'identifiant public du compte (`boarding-pass-account-<publicId>`). Avant, elle
// portait son numéro (`boarding-pass-user-<id>`), qui se retrouve d'un serveur à l'autre.
// IndexedDB ne sait pas renommer : on recopie, puis on supprime l'ancienne.
//
// Rien ne doit se perdre, même si l'app se ferme au milieu ou si un autre onglet écrit encore
// dans l'ancienne base. D'où trois règles :
// - la reprise n'a pas d'état : tant que l'ancienne base existe, chaque ouverture la fusionne ;
// - la copie tient dans une transaction, puis se relit avant toute suppression ;
// - l'ancienne n'est vidée que sous un accès exclusif (changement de version), après avoir
//   vérifié qu'elle ne contient rien de plus que ce qui a été copié.

import { deleteDB, openDB, type IDBPDatabase, type IDBPTransaction } from 'idb'

import type { Account } from '@/services/api'
import type { GameEvent } from '@/core/events'

import { accountDbName, legacyDbName, openUserDb, type UserDbSchema } from './db'

/** Clés du `localStorage` propres à un compte, suivies de son numéro ou de son `publicId`. */
const ACCOUNT_KEYS = ['boarding-pass-rewards-seen-', 'boarding-pass-session-']
const OWNER_KEY = 'boarding-pass-legacy-owner-'
const KNOWN_KEY = 'boarding-pass-public-id-'
const PROFILE_KEY = 'profile'
const STORES = ['events', 'outbox', 'meta'] as const

/** Attente maximale de l'ancienne base, à chaque ouverture : un autre onglet peut la tenir verrouillée. */
const LEGACY_TIMEOUT_MS = 3_000

export type AccountRef = Pick<Account, 'id' | 'publicId' | 'createdAt'>

interface CachedProfile {
  profile: { updatedAt: string }
  dirty: boolean
}

interface Snapshot {
  events: GameEvent[]
  outbox: GameEvent[]
  profile: CachedProfile | undefined
}

/**
 * Retient à qui est l'ancienne base de ce numéro, d'après le compte gardé sur l'appareil. La
 * date de création distingue deux comptes de même numéro sur deux serveurs.
 *
 * Un compte sans `publicId` s'est servi de l'ancienne base : il fait foi. Un compte qui en a un
 * a pu s'en servir aussi, car l'ancienne app garde telle quelle la réponse d'un serveur à jour :
 * il ne compte que si rien n'est noté.
 */
export function rememberLegacyOwner(account: AccountRef): void {
  if (!account.createdAt) return
  try {
    if (account.publicId && localStorage.getItem(OWNER_KEY + account.id) !== null) return
    localStorage.setItem(OWNER_KEY + account.id, account.createdAt)
  } catch {
    // Sans cette note, l'ancienne base sera reprise par le premier compte de ce numéro
  }
}

/** Vrai si l'ancienne base de ce numéro est connue pour appartenir à un autre compte. */
function belongsToAnother(account: AccountRef): boolean {
  try {
    const owner = Date.parse(localStorage.getItem(OWNER_KEY + account.id) ?? '')
    const mine = Date.parse(account.createdAt)
    // Date absente ou illisible : dans le doute on reprend, ne rien montrer serait une perte
    return !Number.isNaN(owner) && !Number.isNaN(mine) && owner !== mine
  } catch {
    return false
  }
}

/** Un compte se reconnaît d'une version du serveur à l'autre par son numéro et sa création. */
const knownKey = (account: AccountRef) =>
  account.createdAt ? `${KNOWN_KEY}${account.id}-${account.createdAt}` : null

/** Dernier `publicId` de ce compte sur l'appareil ; survit à la déconnexion. */
export function knownPublicId(account: AccountRef): string | null {
  try {
    const key = knownKey(account)
    return key && localStorage.getItem(key)
  } catch {
    return null
  }
}

function rememberPublicId(account: AccountRef): void {
  try {
    const key = knownKey(account)
    if (key && account.publicId) localStorage.setItem(key, account.publicId)
  } catch {
    // Sert seulement si le serveur change un jour le `publicId` du compte
  }
}

function forgetLegacyOwner(id: number): void {
  try {
    localStorage.removeItem(OWNER_KEY + id)
  } catch {
    // Note sans effet une fois l'ancienne base supprimée
  }
}

function moveLocalKeys(id: number, publicId: string): void {
  try {
    for (const key of ACCOUNT_KEYS) {
      const value = localStorage.getItem(key + id)
      if (value === null) continue
      if (localStorage.getItem(key + publicId) === null) localStorage.setItem(key + publicId, value)
      localStorage.removeItem(key + id)
    }
  } catch {
    // localStorage indisponible : une animation rejouera, rien de plus
  }
}

/** Bases du compte sur cet appareil : la sienne, et les précédentes pas encore reprises. */
export function accountDatabases(account: AccountRef): string[] {
  const names = new Set<string>()
  for (const id of [account.publicId, knownPublicId(account)]) if (id) names.add(accountDbName(id))
  if (!belongsToAnother(account)) names.add(legacyDbName(account.id))
  return [...names]
}

/**
 * Retire du `localStorage` les clés du compte. Celles qui portent son `publicId` ne peuvent pas
 * être à un autre ; celles qui portent son numéro ne partent que si rien ne les dit à un autre.
 */
export function forgetAccountKeys(account: AccountRef): void {
  try {
    const ids = [account.publicId, knownPublicId(account)].filter((id) => !!id) as string[]
    const mine = new Set<string>()
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i)
      if (key && ids.some((id) => key.includes(id))) mine.add(key)
    }
    const known = knownKey(account)
    if (known) mine.add(known)
    if (!belongsToAnother(account)) {
      mine.add(OWNER_KEY + account.id)
      for (const key of ACCOUNT_KEYS) mine.add(key + account.id)
    }
    for (const key of mine) localStorage.removeItem(key)
  } catch {
    // localStorage indisponible : il n'y a rien à retirer
  }
}

/** Ouvre une base précédente, ou renvoie `null` si elle n'existe pas (sans la créer). */
async function openLegacy(name: string): Promise<IDBPDatabase<UserDbSchema> | null> {
  let missing = false
  try {
    return await openDB<UserDbSchema>(name, undefined, {
      upgrade(_db, oldVersion, _newVersion, tx) {
        // Sans version demandée, `upgrade` ne passe que pour une base qui n'existait pas
        if (oldVersion !== 0) return
        missing = true
        tx.done.catch(() => {})
        tx.abort()
      },
    })
  } catch (error) {
    if (missing) return null
    throw error
  }
}

/** `openLegacy`, sans attendre plus de `LEGACY_TIMEOUT_MS`. */
async function openLegacyInTime(name: string): Promise<IDBPDatabase<UserDbSchema> | null> {
  const opening = openLegacy(name)
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      // Ouverte trop tard : on la referme, pour ne pas la verrouiller à notre tour
      opening.then((db) => db?.close()).catch(() => {})
      reject(new Error(`Base ${name} verrouillée par un autre onglet`))
    }, LEGACY_TIMEOUT_MS)
  })
  try {
    return await Promise.race([opening, late])
  } finally {
    clearTimeout(timer)
  }
}

async function read(
  tx: IDBPTransaction<UserDbSchema, typeof STORES, 'readonly' | 'versionchange'>,
): Promise<Snapshot> {
  const [events, outbox, profile] = await Promise.all([
    tx.objectStore('events').getAll(),
    tx.objectStore('outbox').getAll(),
    tx.objectStore('meta').get(PROFILE_KEY),
  ])
  return { events, outbox, profile: profile as CachedProfile | undefined }
}

/** Le profil de l'ancienne base l'emporte s'il manque, ou s'il porte une modification à envoyer. */
function keepsLegacyProfile(
  legacy: CachedProfile | undefined,
  current: CachedProfile | undefined,
): legacy is CachedProfile {
  if (!legacy) return false
  if (!current) return true
  return (
    legacy.dirty && Date.parse(legacy.profile.updatedAt) > Date.parse(current.profile.updatedAt)
  )
}

/**
 * Fusionne `source` dans la base du compte, en une transaction, puis relit ce qui est écrit.
 * Le curseur n'est pas repris : l'app relit tout le journal du serveur, qui complète ainsi une
 * base dont le curseur viendrait d'ailleurs. Renvoyer un événement déjà accepté est sans effet.
 */
async function merge(source: Snapshot, name: string): Promise<void> {
  const db = await openUserDb(name)
  try {
    const tx = db.transaction(STORES, 'readwrite')
    const current = (await tx.objectStore('meta').get(PROFILE_KEY)) as CachedProfile | undefined
    // Une écriture refusée annule la transaction : l'erreur se lit une seule fois, sur `done`
    const write = (put: Promise<unknown>) => void put.catch(() => {})
    tx.done.catch(() => {})
    for (const event of source.events) write(tx.objectStore('events').put(event))
    for (const event of source.outbox) write(tx.objectStore('outbox').put(event))
    if (keepsLegacyProfile(source.profile, current)) {
      write(tx.objectStore('meta').put(source.profile, PROFILE_KEY))
    }
    await tx.done

    const check = db.transaction(['events', 'outbox'])
    const [events, outbox] = await Promise.all([
      check.objectStore('events').getAllKeys(),
      check.objectStore('outbox').getAllKeys(),
    ])
    if (!covers(events, source.events) || !covers(outbox, source.outbox)) {
      throw new Error('Copie du journal incomplète')
    }
  } finally {
    db.close()
  }
}

function covers(ids: readonly string[], events: readonly GameEvent[]): boolean {
  const known = new Set(ids)
  return events.every((e) => known.has(e.id))
}

/**
 * Supprime l'ancienne base si elle ne contient que `copied`. Le changement de version donne un
 * accès exclusif : tant qu'un autre onglet la tient, rien ne se passe, et le prochain lancement
 * recommence. Renvoie faux dans ce cas, sans attendre l'autre onglet. La demande reste alors en
 * attente du navigateur : si elle aboutit plus tard, elle refait la même vérification.
 */
function removeLegacy(name: string, version: number, copied: Snapshot): Promise<boolean> {
  return new Promise((resolve) => {
    let emptied = false
    // Notre demande peut attendre derrière celle d'un autre onglet, sans signal `blocked`
    setTimeout(() => resolve(false), LEGACY_TIMEOUT_MS)
    openDB<UserDbSchema>(name, version + 1, {
      blocked: () => resolve(false),
      async upgrade(_db, oldVersion, _newVersion, tx) {
        tx.done.catch(() => {})
        // Déjà supprimée par un autre onglet : on ne la recrée pas
        if (oldVersion === 0) return tx.abort()
        try {
          const last = await read(tx as never)
          const same =
            covers(
              copied.events.map((e) => e.id),
              last.events,
            ) &&
            covers(
              copied.outbox.map((e) => e.id),
              last.outbox,
            ) &&
            JSON.stringify(last.profile) === JSON.stringify(copied.profile)
          if (!same) return tx.abort()
          await Promise.all(STORES.map((store) => tx.objectStore(store).clear()))
          emptied = true
        } catch {
          tx.abort()
        }
      },
    })
      .then(async (db) => {
        db.close()
        // Vidée : une suppression manquée ou tardive ne perd plus rien
        if (emptied) await deleteDB(name, { blocked: () => resolve(true) })
        resolve(emptied)
      })
      .catch(() => resolve(false))
  })
}

/**
 * Reprend la base `source` dans `name`. Renvoie de quoi la supprimer ensuite, qui répond vrai
 * quand elle n'existe plus.
 */
async function copy(source: string, name: string): Promise<() => Promise<boolean>> {
  const old = await openLegacyInTime(source)
  if (!old) return () => Promise.resolve(true)
  const version = old.version
  let copied: Snapshot
  try {
    copied = await read(old.transaction(STORES) as never)
  } finally {
    old.close()
  }
  try {
    await merge(copied, name)
  } catch (error) {
    throw new CopyError(copied.events.length > 0 || copied.outbox.length > 0, error)
  }
  return () => removeLegacy(source, version, copied)
}

/** La base d'origine se lit, mais sa copie a échoué. */
class CopyError extends Error {
  constructor(
    readonly hadData: boolean,
    readonly cause: unknown,
  ) {
    super('Copie de la base du compte en échec')
  }
}

/**
 * Nom de la base à ouvrir pour ce compte, après reprise des précédentes :
 * - celle nommée par le numéro du compte, d'avant `publicId` ;
 * - celle d'un autre `publicId` du même compte : un serveur revenu à une version d'avant, puis
 *   remis à jour, en a tiré un nouveau.
 *
 * Un serveur pas encore à jour ne donne pas de `publicId` : l'ancienne base continue de servir.
 * Ne rejette jamais : une reprise impossible laisse la base d'origine intacte, et l'app s'en sert
 * tant que la nouvelle est vide. `onCopied` passe avant toute suppression : c'est le moment de
 * garder le compte, pour qu'un lancement hors ligne ouvre la nouvelle base.
 */
export async function prepareAccountDb(
  account: AccountRef,
  onCopied: () => void = () => {},
): Promise<string> {
  const legacyName = legacyDbName(account.id)
  if (!account.publicId) return legacyName
  const name = accountDbName(account.publicId)
  const known = knownPublicId(account)
  const foreign = belongsToAnother(account)
  if (!foreign) moveLocalKeys(account.id, account.publicId)

  const sources: string[] = []
  if (!foreign) sources.push(legacyName)
  if (known && known !== account.publicId) sources.push(accountDbName(known))

  const removals: { source: string; remove: () => Promise<boolean> }[] = []
  let fallback: string | null = null
  for (const source of sources) {
    try {
      removals.push({ source, remove: await copy(source, name) })
    } catch (error) {
      console.error('Reprise de la base du compte en échec, nouvel essai plus tard', error)
      if (error instanceof CopyError && error.hadData) fallback = source
    }
  }

  onCopied()
  let done = removals.length === sources.length
  for (const { source, remove } of removals) {
    const removed = await remove()
    if (removed && source === legacyName) forgetLegacyOwner(account.id)
    done &&= removed
  }
  // Une base pas encore reprise en entier reste connue, pour le prochain lancement
  if (done || !known) rememberPublicId(account)
  return fallback !== null && (await isEmpty(name)) ? fallback : name
}

async function isEmpty(name: string): Promise<boolean> {
  try {
    const db = await openUserDb(name)
    try {
      return (await db.count('events')) === 0 && (await db.count('outbox')) === 0
    } finally {
      db.close()
    }
  } catch {
    return true
  }
}
