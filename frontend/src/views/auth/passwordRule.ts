// Règle des nouveaux mots de passe, vérifiée par le serveur (`backend/services/passwords.py`).
import { ApiError } from '@/services/api'

export const MIN_PASSWORD = 10
export const PASSWORD_HINT = `${MIN_PASSWORD} caractères au moins. Évite un mot de passe courant.`

const REASONS: Record<string, string> = {
  password_too_short: `Ce mot de passe est trop court : ${MIN_PASSWORD} caractères au moins.`,
  password_too_long: 'Ce mot de passe est trop long.',
  password_too_common: 'Ce mot de passe est trop courant. Choisis-en un autre.',
  password_is_username: 'Ton mot de passe doit être différent de ton identifiant.',
}

/** Pourquoi le serveur refuse ce mot de passe ; `null` si le refus vient d'autre chose. */
export function passwordRefusal(error: ApiError): string | null {
  if (error.status !== 422 || !Array.isArray(error.detail)) return null
  for (const reason of error.detail as { type?: unknown }[]) {
    const message = REASONS[String(reason?.type)]
    if (message) return message
  }
  return null
}
