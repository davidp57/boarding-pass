// Session de l'apprenant (voir docs/api.md, « Comptes »).
// Le compte est gardé dans localStorage (identifiant et rôle, rien de secret) : sans réseau,
// l'app s'ouvre sur la dernière session connue au lieu de renvoyer vers la connexion.
// Ouvrir une session ouvre le profil et le journal du compte ; la fermer les referme.

import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import {
  ApiError,
  NetworkError,
  WRONG_PASSWORD,
  authApi,
  isTransient,
  type Account,
} from '@/services/api'
import {
  forgetAccount,
  knownPublicId,
  markDeletion,
  pendingDeletions,
  prepareAccountDb,
  rememberLegacyOwner,
  unmarkDeletion,
  type PendingDeletion,
} from '@/services/sync'

import { useGameStore } from './game'
import { useProfileStore } from './profile'

const ACCOUNT_KEY = 'bp.account'

/** Passé ce délai, une demande de suppression restée sans réponse n'est plus en route. */
const DELETION_LOST_MS = 60_000

/** Suppression demandée, réponse perdue, et le serveur n'a pas pu dire ce qu'il en est. */
export class DeletionUnconfirmed extends Error {
  constructor() {
    super('Suppression du compte sans réponse du serveur')
    this.name = 'DeletionUnconfirmed'
  }
}

/** Le serveur a dit non : le compte existe toujours. */
function refusesDeletion(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false
  return error.detail === WRONG_PASSWORD || [409, 422, 429].includes(error.status)
}

/**
 * - `unknown` : pas encore vérifiée ;
 * - `authenticated` : session valide, ou dernière session connue quand le serveur est injoignable ;
 * - `anonymous` : pas de session, il faut se connecter.
 */
export type AuthStatus = 'unknown' | 'authenticated' | 'anonymous'

// localStorage peut être indisponible (navigation privée, quota) : on fait alors sans cache
function readCachedAccount(): Account | null {
  try {
    const raw = localStorage.getItem(ACCOUNT_KEY)
    return raw ? (JSON.parse(raw) as Account) : null
  } catch {
    return null
  }
}

function writeCachedAccount(account: Account | null): void {
  try {
    if (account) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account))
    else localStorage.removeItem(ACCOUNT_KEY)
  } catch {
    // Sans cache, l'app demandera la connexion si elle démarre hors ligne
  }
}

/** Le compte gardé dit à qui est l'ancienne base de ce numéro : à noter avant de l'oublier. */
function noteLegacyOwner(): void {
  const cached = readCachedAccount()
  if (cached) rememberLegacyOwner(cached)
}

type AccountIdentity = Pick<Account, 'id' | 'publicId' | 'createdAt'>

/** Même compte sur le même serveur : deux serveurs donnent le même numéro à des comptes différents. */
function sameAccount(a: AccountIdentity, b: AccountIdentity): boolean {
  if (a.id !== b.id) return false
  if (a.publicId && b.publicId) return a.publicId === b.publicId
  return a.createdAt === b.createdAt
}

/**
 * Un serveur revenu à une version sans `publicId` ne le donne plus : on garde celui déjà connu,
 * sinon l'app rouvrirait l'ancienne base et l'apprenant ne verrait plus ses actions en attente.
 */
function withKnownPublicId(account: Account): Account {
  if (account.publicId) return account
  const publicId = knownPublicId(account)
  return publicId ? { ...account, publicId } : account
}

export const useAuthStore = defineStore('auth', () => {
  const account = ref<Account | null>(null)
  const status = ref<AuthStatus>('unknown')
  const isAdmin = computed(() => account.value?.role === 'admin')

  /** Distingue deux comptes sur l'appareil, pour les clés du `localStorage`. */
  const accountKey = computed(() =>
    account.value ? (account.value.publicId ?? String(account.value.id)) : undefined,
  )

  // Numéro de session : une fermeture (401) pendant la reprise de la base locale l'invalide
  let session = 0

  async function startSession(received: Account): Promise<void> {
    const next = withKnownPublicId(received)
    if (
      account.value &&
      (account.value.id !== next.id || account.value.publicId !== next.publicId)
    ) {
      await endSession()
    }
    const mine = ++session
    noteLegacyOwner()
    const dbName = await prepareAccountDb(next, () => {
      if (mine === session) writeCachedAccount(next)
    })
    if (mine !== session) return
    account.value = next
    status.value = 'authenticated'
    writeCachedAccount(next)
    await Promise.all([useProfileStore().open(dbName), useGameStore().open(dbName)])
  }

  /** Ferme la session sur l'appareil. Le journal non envoyé reste en base pour la prochaine fois. */
  async function endSession(): Promise<void> {
    session += 1
    noteLegacyOwner()
    account.value = null
    status.value = 'anonymous'
    writeCachedAccount(null)
    await Promise.all([useProfileStore().close(), useGameStore().close()])
  }

  /**
   * Au démarrage : demande au serveur qui est connecté ; hors ligne ou serveur indisponible,
   * reprend la dernière session.
   */
  async function init(): Promise<void> {
    window.addEventListener('online', refreshCachedAccount)
    await settleDeletions()
    try {
      await startSession(await authApi.me())
    } catch (error) {
      // Serveur injoignable ou indisponible : l'app s'ouvre sur la dernière session connue
      if (isTransient(error)) {
        const cached = readCachedAccount()
        if (cached) await startSession(cached)
        else status.value = 'anonymous'
        return
      }
      if (error instanceof ApiError && error.unauthorized) {
        await endSession()
        return
      }
      // Réponse inattendue : on demande la connexion plutôt que de rester sur « inconnu »
      status.value = 'anonymous'
      throw error
    }
  }

  /**
   * Session ouverte hors ligne sur un compte gardé sans `publicId` : au retour du réseau, on le
   * demande et on le garde pour le prochain lancement. La base ouverte ne change pas en route :
   * une activité en cours y écrit.
   */
  async function refreshCachedAccount(): Promise<void> {
    const current = account.value
    if (!current || current.publicId) return
    try {
      const fresh = await authApi.me()
      if (account.value === current && fresh.publicId && sameAccount(current, fresh)) {
        writeCachedAccount(fresh)
      }
    } catch {
      // Toujours pas de réponse : le prochain lancement le demandera
    }
  }

  async function login(username: string, password: string): Promise<void> {
    await startSession(await authApi.login(username, password))
  }

  /** Inscription avec le jeton d'une invitation. */
  async function register(token: string, username: string, password: string): Promise<void> {
    await startSession(await authApi.register(token, username, password))
  }

  /** Nouveau mot de passe avec le jeton d'un lien de réinitialisation. */
  async function resetPassword(token: string, password: string): Promise<void> {
    await startSession(await authApi.reset(token, password))
  }

  /** Déconnexion : il faut le réseau, seul le serveur peut effacer le cookie de session. */
  async function logout(): Promise<void> {
    await authApi.logout()
    await endSession()
  }

  /** Session perdue (401 sur une route protégée) : on referme tout sans appeler le serveur. */
  async function handleUnauthorized(): Promise<void> {
    if (status.value !== 'anonymous') await endSession()
    // Session perdue parce que le compte n'existe plus ?
    await settleDeletions()
  }

  /** Change le mot de passe ; les autres appareils sont déconnectés, pas celui-ci. */
  async function changePassword(current: string, next: string): Promise<void> {
    await authApi.changePassword(current, next)
  }

  async function logoutOthers(): Promise<void> {
    await authApi.logoutOthers()
  }

  /**
   * Supprime le compte sur le serveur, puis tout ce que l'appareil en garde. Demande le réseau.
   * Si la réponse se perd, le serveur est interrogé ; sans réponse non plus, `DeletionUnconfirmed`,
   * et `settleDeletions` finira le travail.
   */
  async function deleteAccount(password: string): Promise<void> {
    if (!navigator.onLine) throw new NetworkError('hors ligne')
    // Compte gardé sans `publicId` par une version précédente : il nomme ce qu'il faut effacer
    const known = account.value?.publicId ? account.value : await authApi.me()
    if (!known.publicId) throw new Error('Compte sans identifiant public')
    const mark = markDeletion({ ...known, publicId: known.publicId })
    try {
      await authApi.deleteAccount(password)
    } catch (error) {
      if (refusesDeletion(error)) {
        unmarkDeletion(mark.publicId)
        throw error
      }
      const exists = await authApi.accountExists(mark.publicId).catch(() => null)
      if (exists === null) throw new DeletionUnconfirmed()
      if (exists) throw error
    }
    await forget(mark)
  }

  /** Referme la session de ce compte si elle est ouverte, puis efface ce que l'appareil en garde. */
  async function forget(mark: PendingDeletion): Promise<boolean> {
    const open = account.value !== null && sameAccount(account.value, mark)
    if (open) await endSession()
    const cached = readCachedAccount()
    if (cached && sameAccount(cached, mark)) writeCachedAccount(null)
    await forgetAccount(mark)
    return open
  }

  /**
   * Suppressions demandées sur cet appareil et restées sans réponse : redemande au serveur, et
   * efface les comptes qui n'existent plus. Renvoie vrai si la session ouverte était de ceux-là.
   */
  async function settleDeletions(): Promise<boolean> {
    let closed = false
    for (const mark of pendingDeletions()) {
      try {
        if (!(await authApi.accountExists(mark.publicId))) closed = (await forget(mark)) || closed
        else if (Date.now() - mark.askedAt > DELETION_LOST_MS) unmarkDeletion(mark.publicId)
      } catch {
        // Serveur injoignable : la note reste, on redemandera
      }
    }
    return closed
  }

  return {
    account,
    accountKey,
    status,
    isAdmin,
    init,
    login,
    register,
    resetPassword,
    logout,
    changePassword,
    logoutOthers,
    deleteAccount,
    settleDeletions,
    handleUnauthorized,
  }
})
