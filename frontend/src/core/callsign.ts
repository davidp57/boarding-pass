// Indicatif radio (voir docs/architecture.md, « Indicatif radio »). Le contenu écrit `{callsign}` ;
// le catalogue le remplace par le nom de la patrouille choisie (`content/catalog.ts`), avant tout
// affichage, toute voix et toute comparaison. Pur.

import type { Flight, Flights } from '@/types/generated/flights'

// Chemin relatif, et pas `@content` : `scripts/bench_sentences.py` compile ce fichier sans Vite
import data from '../../../content/flights.json'
import { wordSimilarity } from './phonetic'

export type { Flight }

/** Marqueur du contenu, le même que `CALLSIGN_MARKER` dans `backend/content/speech.py`. */
export const CALLSIGN_MARKER = '{callsign}'

const content = data as Flights

/** Patrouilles proposées, dans l'ordre du choix. */
export const FLIGHTS: readonly Flight[] = content.flights

/** Ce que le profil dit de l'indicatif. */
export interface CallsignChoice {
  /** Identifiant de la patrouille ; nul ou absent tant que l'apprenant n'a pas choisi. */
  callsign?: string | null
}

/** La patrouille choisie, ou celle par défaut : rien de choisi, ou patrouille retirée de la liste. */
export function resolveFlight(id?: string | null): Flight {
  return (
    FLIGHTS.find((flight) => flight.id === id) ??
    FLIGHTS.find((flight) => flight.id === content.default)!
  )
}

/** L'apprenant a-t-il choisi une patrouille encore proposée ? */
export function hasChosenFlight(choice: CallsignChoice): boolean {
  return FLIGHTS.some((flight) => flight.id === choice.callsign)
}

/** Le contenu `value` porte-t-il le marqueur, à n'importe quelle profondeur ? */
export function hasCallsign(value: unknown): boolean {
  if (typeof value === 'string') return value.includes(CALLSIGN_MARKER)
  return typeof value === 'object' && value !== null && Object.values(value).some(hasCallsign)
}

/** Copie de `value` où chaque marqueur est remplacé par le nom de la patrouille. */
export function fillCallsign<T>(value: T, flight: Flight): T {
  const fill = (node: unknown): unknown => {
    if (typeof node === 'string') return node.split(CALLSIGN_MARKER).join(flight.name)
    if (Array.isArray(node)) return node.map(fill)
    if (typeof node !== 'object' || node === null) return node
    return Object.fromEntries(Object.entries(node).map(([key, child]) => [key, fill(child)]))
  }
  return fill(value) as T
}

// ── À l'oral ─────────────────────────────────────────────────────────────────

/** Ce qui suit un indicatif : le numéro dans la patrouille, ou la patrouille entière. */
const AFTER = new Set(['one', 'two', 'flight'])

/** Indicatifs d'une phrase attendue (mots normalisés) : « ninja one », « ninja flight ». */
export function callsignsIn(words: readonly string[]): { index: number; flight: Flight }[] {
  return words.flatMap((word, index) => {
    if (!AFTER.has(words[index + 1] ?? '')) return []
    const flight = FLIGHTS.find((f) => f.name.toLowerCase() === word)
    return flight ? [{ index, flight }] : []
  })
}

function nearness(said: string, flight: Flight): number {
  const spellings = [flight.name.toLowerCase(), ...(flight.homophones ?? [])]
  return Math.max(...spellings.map((s) => wordSimilarity(s.replace(/[^\p{L}]/gu, ''), said)))
}

/**
 * Le mot entendu tient-il lieu de cet indicatif ? Un nom propre s'écorche souvent à l'écrit : il
 * suffit que le mot y ressemble (`floor`), et plus qu'à toute autre patrouille.
 */
export function soundsLikeFlight(said: string, flight: Flight, floor: number): boolean {
  const own = nearness(said, flight)
  return own >= floor && FLIGHTS.every((f) => f.id === flight.id || nearness(said, f) < own)
}

/** Ce que la reconnaissance écrit pour « one » après un nom propre : « Ninja I », « Pinder Wan ». */
const ONE = ['i', 'wan', 'wans', 'wand', 'wands', 'won']

/**
 * Le mot entendu `word`, relu si c'est le numéro d'un indicatif attendu : « one » quand il suit le
 * nom (`previous`), ou le nom et « one » quand ils sont collés (« pinderwan »). Rend les mots relus.
 */
export function readFlightNumber(
  word: string,
  previous: string | undefined,
  flights: readonly Flight[],
  floor: number,
): string[] {
  const named = (said: string) => flights.some((flight) => soundsLikeFlight(said, flight, floor))
  if (previous !== undefined && ONE.includes(word) && named(previous)) return ['one']
  const tail = [...ONE, 'one'].find((one) => one !== 'i' && word.endsWith(one))
  const head = tail && word.slice(0, -tail.length)
  return head && named(head) ? [head, 'one'] : [word]
}
