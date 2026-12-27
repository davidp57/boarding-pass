// Messages d'erreur des écrans de compte, en français, à partir des erreurs de l'API.

import { ApiError, NetworkError, WRONG_PASSWORD } from '@/services/api'

import { passwordRefusal } from './passwordRule'

export type AuthAction = 'login' | 'register' | 'reset'
export type AccountAction = 'password' | 'logout-others' | 'delete'

const SERVER_TROUBLE = 'Le serveur a rencontré un problème. Réessaie dans un instant.'

function tooManyAttempts(error: ApiError): string {
  const wait = error.retryAfter ? Math.ceil(error.retryAfter / 60) : null
  return wait
    ? `Trop d'essais. Réessaie dans ${wait} minute${wait > 1 ? 's' : ''}.`
    : "Trop d'essais. Réessaie dans quelques minutes."
}

/** Erreurs de « Mon compte », où une session est déjà ouverte. */
export function accountErrorMessage(error: unknown, action: AccountAction): string {
  if (error instanceof NetworkError) {
    // En ligne, la demande a pu aboutir sans que la réponse revienne
    return action === 'password' && navigator.onLine
      ? "Le serveur n'a pas répondu. Si l'app te demande de te reconnecter, essaie ton nouveau mot de passe."
      : 'Cette action demande le réseau. Réessaie une fois en ligne.'
  }
  if (error instanceof ApiError) {
    if (error.status === 429) return tooManyAttempts(error)
    if (error.detail === WRONG_PASSWORD) return "Ce mot de passe n'est pas le bon."
    if (error.unauthorized) return 'Ta session est fermée. Reconnecte-toi, puis réessaie.'
    if (error.status === 409 && action === 'delete') {
      return "Tu es le seul admin : ton compte ne peut pas être supprimé. Il faut d'abord un autre admin."
    }
    const refusal = passwordRefusal(error)
    if (refusal) return refusal
  }
  return SERVER_TROUBLE
}

export function authErrorMessage(error: unknown, action: AuthAction): string {
  if (error instanceof NetworkError) {
    return 'Pas de connexion au serveur. Vérifie ton réseau et réessaie.'
  }
  if (error instanceof ApiError) {
    if (error.status === 429) return tooManyAttempts(error)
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
      return (
        passwordRefusal(error) ??
        'Identifiant : 3 à 32 caractères (lettres, chiffres, point, tiret, soulignement).'
      )
    }
  }
  return SERVER_TROUBLE
}
