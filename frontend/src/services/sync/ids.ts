// Identifiant et horodatage d'un événement, créés sur l'appareil.

/** UUID v4. `crypto.randomUUID` n'existe qu'en contexte sécurisé : en HTTP sur le réseau local
 * (téléphone de test sur l'IP du poste), on le fabrique depuis `getRandomValues`. */
export function uuidv4(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6]! & 0x0f) | 0x40 // version 4
  bytes[8] = (bytes[8]! & 0x3f) | 0x80 // variante RFC 4122
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0')

/**
 * Heure locale de l'appareil en ISO 8601 avec son décalage, par exemple
 * `2026-12-20T18:04:11.250+01:00` : le serveur la garde telle quelle.
 */
export function localIsoTimestamp(date: Date = new Date()): string {
  const offset = -date.getTimezoneOffset()
  const sign = offset >= 0 ? '+' : '-'
  const abs = Math.abs(offset)
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` +
    `.${pad(date.getMilliseconds(), 3)}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  )
}
