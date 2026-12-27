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

/** Convertit un numéro de jour en `AAAA-MM-JJ`. */
export function fromEpochDay(epochDay: number): string {
  return new Date(epochDay * MS_PER_DAY).toISOString().slice(0, 10)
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
