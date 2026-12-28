// Jours calendaires dans le fuseau du profil.
// Un jour se manipule en interne comme un numéro de jour depuis le 1970-01-01 (« epoch day »),
// et s'expose en chaîne `AAAA-MM-JJ`.

const MS_PER_DAY = 86_400_000
const QUARTER_HOUR = 900_000

const formatters = new Map<string, Intl.DateTimeFormat>()

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
    formatters.set(timeZone, formatter)
  }
  return formatter
}

// `formatToParts` plutôt que `format` : l'ordre des champs d'une locale peut varier d'un moteur à l'autre.
function formatDay(formatter: Intl.DateTimeFormat, instant: Date | number): string {
  const parts: Record<string, string> = {}
  for (const part of formatter.formatToParts(instant)) parts[part.type] = part.value
  return `${parts.year}-${parts.month}-${parts.day}`
}

/** Convertit `AAAA-MM-JJ` en numéro de jour. */
export function toEpochDay(day: string): number {
  const [y, m, d] = day.split('-').map(Number)
  return Math.round(Date.UTC(y!, m! - 1, d!) / MS_PER_DAY)
}

const days = new Map<number, string>()

/** Convertit un numéro de jour en `AAAA-MM-JJ`. Gardé : chaque mot du journal en demande deux. */
export function fromEpochDay(epochDay: number): string {
  let day = days.get(epochDay)
  if (day === undefined) {
    day = new Date(epochDay * MS_PER_DAY).toISOString().slice(0, 10)
    days.set(epochDay, day)
  }
  return day
}

/**
 * `Date.parse`, plus vite sur la forme que l'app écrit : `2026-12-27T18:30:00.000+01:00` (ou `Z`).
 * Toute autre forme, et tout champ hors bornes, passe par `Date.parse`. Les jours 29 à 31 aussi :
 * ils n'existent pas dans tous les mois.
 */
export function parseInstant(ts: string): number {
  const utc = ts.length === 24 && ts.endsWith('Z')
  if (!utc && (ts.length !== 29 || ts[26] !== ':')) return Date.parse(ts)
  // Un caractère qui n'est pas un chiffre donne un nombre hors bornes, ou `NaN`
  const two = (at: number) => {
    const tens = ts.charCodeAt(at) - 48
    const units = ts.charCodeAt(at + 1) - 48
    return tens >= 0 && tens <= 9 && units >= 0 && units <= 9 ? tens * 10 + units : NaN
  }
  const year = two(0) * 100 + two(2)
  const month = two(5)
  const day = two(8)
  const [hour, minute, second] = [two(11), two(14), two(17)]
  const millis = two(20) * 10 + (two(21) % 10)
  const separators =
    ts[4] === '-' && ts[7] === '-' && ts[10] === 'T' && ts[13] === ':' && ts[16] === ':'
  let offset = 0
  if (!utc) {
    const sign = ts[23] === '+' ? 1 : ts[23] === '-' ? -1 : NaN
    const hours = two(24)
    const minutes = two(27)
    offset = hours <= 23 && minutes <= 59 ? sign * (hours * 60 + minutes) * 60_000 : NaN
  }
  const inBounds =
    year >= 1000 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= 28 &&
    hour <= 23 &&
    minute <= 59 &&
    second <= 59 &&
    !Number.isNaN(millis)
  if (!separators || ts[19] !== '.' || !inBounds || Number.isNaN(offset)) return Date.parse(ts)
  return Date.UTC(year, month - 1, day, hour, minute, second, millis) - offset
}

/**
 * Index de la semaine ISO (lundi → dimanche) d'un numéro de jour.
 * Le 1970-01-01 est un jeudi : le lundi de sa semaine est le jour -3.
 */
export function isoWeekIndex(epochDay: number): number {
  return Math.floor((epochDay + 3) / 7)
}

/** Jour `AAAA-MM-JJ` d'un instant dans un fuseau donné. */
export function dayOf(instant: Date | number, timeZone: string): string {
  return formatDay(formatterFor(timeZone), instant)
}

const offsetFormatters = new Map<string, Intl.DateTimeFormat>()

/** Décalage du fuseau à un instant, en millisecondes (heure locale moins heure UTC). */
function offsetAt(timeZone: string, ms: number): number {
  let formatter = offsetFormatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
    })
    offsetFormatters.set(timeZone, formatter)
  }
  const parts: Record<string, number> = {}
  for (const part of formatter.formatToParts(ms)) parts[part.type] = Number(part.value)
  const local = Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!)
  return local - (ms - (ms % 60_000))
}

/**
 * Calcule le numéro de jour local d'instants dans un fuseau, sans appeler `Intl` à chaque instant
 * (budget de 100 ms pour 10 000 événements).
 * Le décalage se met en cache par jour UTC : un fuseau change d'heure au plus une fois par jour.
 * Un jour UTC où le décalage change se résout par quart d'heure : tous les fuseaux en vigueur
 * sont décalés d'un multiple de 15 minutes et changent d'heure sur un quart d'heure.
 */
export function epochDayResolver(timeZone: string): (ms: number) => number {
  let resolver = resolvers.get(timeZone)
  if (!resolver) resolvers.set(timeZone, (resolver = createResolver(timeZone)))
  return resolver
}

// Un seul par fuseau, gardé d'un calcul à l'autre : ses décalages ne changent pas, et les relire
// pour chaque jour du journal pesait autant que le tri
const resolvers = new Map<string, (ms: number) => number>()

function createResolver(timeZone: string): (ms: number) => number {
  const offsetByUtcDay = new Map<number, number | null>()
  const offsetByQuarter = new Map<number, number>()
  return (ms) => {
    const utcDay = Math.floor(ms / MS_PER_DAY)
    let offset = offsetByUtcDay.get(utcDay)
    if (offset === undefined) {
      const atStart = offsetAt(timeZone, utcDay * MS_PER_DAY)
      const atEnd = offsetAt(timeZone, (utcDay + 1) * MS_PER_DAY - 60_000)
      offset = atStart === atEnd ? atStart : null
      offsetByUtcDay.set(utcDay, offset)
    }
    if (offset === null) {
      const quarter = Math.floor(ms / QUARTER_HOUR)
      offset = offsetByQuarter.get(quarter)
      if (offset === undefined) {
        offset = offsetAt(timeZone, quarter * QUARTER_HOUR)
        offsetByQuarter.set(quarter, offset)
      }
    }
    return Math.floor((ms + offset) / MS_PER_DAY)
  }
}
