// Messages d'erreur des écrans de compte, en français, à partir des erreurs de l'API.

import { ApiError, NetworkError } from '@/services/api'

export type AuthAction = 'login' | 'register' | 'reset'

export function authErrorMessage(error: unknown, action: AuthAction): string {
  if (error instanceof NetworkError) {
    return 'Pas de connexion au serveur. Vérifie ton réseau et réessaie.'
  }
  if (error instanceof ApiError) {
    if (error.status === 429) {
      const wait = error.retryAfter ? Math.ceil(error.retryAfter / 60) : null
      return wait
        ? `Trop d'essais. Réessaie dans ${wait} minute${wait > 1 ? 's' : ''}.`
        : "Trop d'essais. Réessaie dans quelques minutes."
    }
    if (action === 'login' && error.status === 401) {
      return 'Identifiant ou mot de passe incorrect.'
    }
    if (action !== 'login' && error.status === 400) {
      return action === 'register'
        ? "Ce lien d'invitation n'est plus valable. Demande un nouveau lien."
        : "Ce lien n'est plus valable. Demande un nouveau lien de réinitialisation."
    }
    if (error.status === 409) return 'Cet identifiant est déjà pris. Choisis-en un autre.'
    if (error.status === 422) {
      return 'Identifiant : 3 à 32 caractères (lettres, chiffres, point, tiret, soulignement). Mot de passe : 8 caractères au moins.'
    }
  }
  return 'Le serveur a rencontré un problème. Réessaie dans un instant.'
}
