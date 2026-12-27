// Stockage de l'app sur l'appareil : le journal, les thèmes, l'audio. Par défaut, le navigateur peut
// l'effacer quand la place manque, et avec lui les actions pas encore envoyées. `persist` lui demande
// de ne pas le faire. Ces fonctions ne lèvent jamais d'erreur : un vieux navigateur n'a pas l'API.

function manager(): Partial<StorageManager> | null {
  return typeof navigator === 'undefined' ? null : (navigator.storage ?? null)
}

/** Le navigateur s'est engagé à garder les données de l'app. */
export async function isStorageDurable(): Promise<boolean> {
  try {
    return (await manager()?.persisted?.()) ?? false
  } catch {
    return false
  }
}

/** Demande un stockage durable, sauf s'il l'est déjà. Rend vrai s'il l'est à la fin. */
export async function requestDurableStorage(): Promise<boolean> {
  if (await isStorageDurable()) return true
  try {
    return (await manager()?.persist?.()) ?? false
  } catch {
    return false
  }
}

/** Place occupée par l'app, en octets ; `null` si le navigateur ne le dit pas. */
export async function storageUsage(): Promise<number | null> {
  try {
    return (await manager()?.estimate?.())?.usage ?? null
  } catch {
    return null
  }
}

/** Taille lisible : « 640 Ko », « 1,2 Mo ». */
export function formatBytes(bytes: number): string {
  if (bytes < 1_000_000) return `${Math.max(1, Math.round(bytes / 1000))}\u00a0Ko`
  const megabytes = (bytes / 1_000_000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })
  return `${megabytes}\u00a0Mo`
}
