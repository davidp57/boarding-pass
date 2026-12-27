// Compte supprimé : ce qu'il faut effacer de l'appareil, même si la réponse du serveur se perd.
//
// La demande est notée dans localStorage avant de partir. La note reste tant que l'issue n'est pas
// connue ou que tout n'est pas effacé : l'app redemande au serveur au retour du réseau et au
// lancement suivant (`auth.settleDeletions`). Rien ne s'efface sur un doute : un 401 peut n'être
// qu'une session fermée depuis un autre appareil, avec des actions encore à envoyer.

import { deleteDB } from 'idb'

import { accountDatabases, forgetAccountKeys, type AccountRef } from './accountDb'

const MARK_KEY = 'bp.deletion-'

export type PendingDeletion = AccountRef & {
  publicId: string
  /** Heure de la demande, en millisecondes. */
  askedAt: number
}

export function markDeletion(account: AccountRef & { publicId: string }): PendingDeletion {
  const { id, publicId, createdAt } = account
  const mark: PendingDeletion = { id, publicId, createdAt, askedAt: Date.now() }
  try {
    localStorage.setItem(MARK_KEY + publicId, JSON.stringify(mark))
  } catch {
    // Sans note, une réponse perdue laissera la base sur l'appareil
  }
  return mark
}

export function unmarkDeletion(publicId: string): void {
  try {
    localStorage.removeItem(MARK_KEY + publicId)
  } catch {
    // Rien n'a pu être noté non plus
  }
}

export function pendingDeletions(): PendingDeletion[] {
  const marks: PendingDeletion[] = []
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i)
      if (!key?.startsWith(MARK_KEY)) continue
      const mark = JSON.parse(localStorage.getItem(key) ?? 'null') as PendingDeletion | null
      if (mark?.publicId) marks.push(mark)
    }
  } catch {
    // Note illisible : on garde la base plutôt que d'effacer au hasard
  }
  return marks
}

/** Supprime une base ; faux si un autre onglet la tient encore ouverte. */
function removeDatabase(name: string): Promise<boolean> {
  return new Promise((resolve) => {
    deleteDB(name, { blocked: () => resolve(false) }).then(
      () => resolve(true),
      () => resolve(false),
    )
  })
}

/**
 * Efface de l'appareil un compte qui n'existe plus : ses bases, puis ses clés de `localStorage`.
 * Ses bases doivent être fermées. Une base tenue par un autre onglet remet la note : le prochain
 * lancement finira.
 */
export async function forgetAccount(mark: PendingDeletion): Promise<void> {
  const removed = await Promise.all(accountDatabases(mark).map(removeDatabase))
  forgetAccountKeys(mark)
  if (removed.includes(false)) markDeletion(mark)
  else unmarkDeletion(mark.publicId)
}
