// Séance gardée sur l'appareil, pour la reprendre (règles dans `core/session.ts`). Une clé par
// compte : une autre personne sur le même téléphone ne la voit pas. Dans localStorage et non dans
// IndexedDB : l'écriture est immédiate, donc sûre quand la page se ferme.

import { parseSavedSession, type SavedSession } from '@/core/session'

const KEY = 'boarding-pass-session-'

export function readSavedSession(account: string | number): SavedSession | null {
  try {
    const raw = localStorage.getItem(KEY + account)
    return raw === null ? null : parseSavedSession(JSON.parse(raw))
  } catch {
    return null
  }
}

export function writeSavedSession(account: string | number, session: SavedSession): void {
  try {
    localStorage.setItem(KEY + account, JSON.stringify(session))
  } catch {
    // localStorage indisponible ou plein : la séance ne pourra pas reprendre, rien de plus
  }
}

export function forgetSavedSession(account: string | number): void {
  try {
    localStorage.removeItem(KEY + account)
  } catch {
    // Rien à oublier
  }
}
