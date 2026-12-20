// Session de l'apprenant (voir docs/api.md, « Comptes »).
// Le compte est gardé dans localStorage (identifiant et rôle, rien de secret) : sans réseau,
// l'app s'ouvre sur la dernière session connue au lieu de renvoyer vers la connexion.
// Ouvrir une session ouvre le profil et le journal du compte ; la fermer les referme.

import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { ApiError, authApi, isTransient, type Account } from '@/services/api'

import { useGameStore } from './game'
import { useProfileStore } from './profile'

const ACCOUNT_KEY = 'bp.account'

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

export const useAuthStore = defineStore('auth', () => {
  const account = ref<Account | null>(null)
  const status = ref<AuthStatus>('unknown')
  const isAdmin = computed(() => account.value?.role === 'admin')

  async function startSession(next: Account): Promise<void> {
    if (account.value && account.value.id !== next.id) await endSession()
    account.value = next
    status.value = 'authenticated'
    writeCachedAccount(next)
    await Promise.all([useProfileStore().open(next.id), useGameStore().open(next.id)])
  }

  /** Ferme la session sur l'appareil. Le journal non envoyé reste en base pour la prochaine fois. */
  async function endSession(): Promise<void> {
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
    if (status.value === 'anonymous') return
    await endSession()
  }

  return {
    account,
    status,
    isAdmin,
    init,
    login,
    register,
    resetPassword,
    logout,
    handleUnauthorized,
  }
})
