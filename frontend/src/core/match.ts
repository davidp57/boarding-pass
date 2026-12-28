// Comparateur de phrases reconnues (voir docs/architecture.md, « Vérification vocale »).
// Compare la phrase attendue aux alternatives de la reconnaissance vocale, mot à mot,
// après une normalisation appliquée des deux côtés. Un mot écorché (« walkout » pour
// « workout ») compte selon sa proximité (`phonetic.ts`) ; le seuil dépend de l'exigence choisie.

import { callsignsIn, readFlightNumber, soundsLikeFlight, type Flight } from './callsign'
import { ordinalWord, TENS, UNITS } from './numbers'
import { wordSimilarity } from './phonetic'
import {
  fixWriting,
  isNumberWord,
  numberSound,
  plainWord,
  radioReader,
  spellsDigits,
} from './radio'

/** Un mot de ce que l'app a entendu, tel que la reconnaissance l'a écrit. */
export interface HeardWord {
  text: string
  /**
   * À mettre en valeur : mot proche d'un mot attendu sans lui être égal (écorché), ou entendu à
   * la place du mot obligatoire.
   */
  close: boolean
}

/** Mot ou expression à dire absolument dans la phrase, quel que soit le reste. */
export interface RequiredWord {
  /** Tel que la phrase l'écrit (« lips », « went pear-shaped »). */
  form: string
  /** Autre forme qui convient aussi, sans être parfaite : le mot tel qu'on l'apprend (« lip »). */
  base?: string
  /** Mots qui sonnent comme `form` : ils valent `form`. */
  homophones?: readonly string[]
}

export interface MatchResult {
  /** Proximité de la meilleure alternative, entre 0 et 1 (1 : tous les mots exacts). */
  score: number
  ok: boolean
  /**
   * Mots attendus absents de la meilleure alternative : leurs places dans la phrase écrite, coupée
   * aux espaces (`missing.ts` les cite et les marque).
   */
  missing: number[]
  /** La meilleure alternative, mot à mot ; absente quand un juge ne compare pas de phrase. */
  heard?: HeardWord[]
  /**
   * Le mot obligatoire, ou l'indicatif de l'apprenant, n'a pas été dit : la phrase est refusée quel
   * que soit son score. `heard` est ce qui a été entendu à sa place, `null` quand rien n'y répond.
   */
  lacking?: { form: string; heard: string | null }
  /**
   * La phrase est refusée, mais son mot obligatoire a été dit, seul : ce mot, comme la phrase
   * l'écrit ou comme on l'apprend. L'essai ne compte pas comme un échec (`isMicFailure`).
   */
  alone?: string
}

/** Un essai refusé est un échec, sauf si l'apprenant a dit le mot appris sans sa phrase. */
export function isMicFailure(result: { ok: boolean; alone?: string }): boolean {
  return !result.ok && result.alone === undefined
}

/** Exigence de prononciation : à quel point un mot écorché passe encore. */
export type Strictness = 'lenient' | 'normal' | 'strict'
/** Réglage du profil : une exigence imposée, ou `auto` (selon le niveau). */
export type PronunciationSetting = 'auto' | Strictness
export type Level = 'beginner' | 'intermediate' | 'advanced'

/** Score minimal d'une phrase validée, par exigence (calibré dans `match.spec.ts`). */
export const THRESHOLDS: Record<Strictness, number> = {
  lenient: 0.6,
  normal: 0.75,
  strict: 0.9,
}

const BY_LEVEL: Record<Level, Strictness> = {
  beginner: 'lenient',
  intermediate: 'normal',
  advanced: 'strict',
}

/** L'exigence qui s'applique : celle du réglage, ou celle du niveau en automatique. */
export function resolveStrictness(
  setting: PronunciationSetting | undefined,
  level: Level | undefined,
): Strictness {
  if (setting && setting !== 'auto') return setting
  return BY_LEVEL[level ?? 'beginner']
}

/** Seuil par défaut, hors profil (tests, page de vitrine). */
export const DEFAULT_THRESHOLD = THRESHOLDS.normal

// Formes contractées dont le pronom ne se devine pas par une règle générale.
const IRREGULAR: Record<string, string> = {
  "can't": 'can not',
  cannot: 'can not',
  "won't": 'will not',
  "shan't": 'shall not',
  "ain't": 'is not',
  "let's": 'let us',
}

// `'s` ne se déplie qu'après ces mots : ailleurs, c'est un possessif (« John's »).
const IS_AFTER = new Set([
  'it',
  'he',
  'she',
  'that',
  'what',
  'where',
  'who',
  'there',
  'here',
  'how',
  'when',
  'why',
])

const SUFFIXES: [string, string][] = [
  ["n't", ' not'],
  ["'re", ' are'],
  ["'ve", ' have'],
  ["'ll", ' will'],
  ["'d", ' would'],
  ["'m", ' am'],
]

function below1000(n: number): string {
  const parts: string[] = []
  if (n >= 100) {
    parts.push(`${UNITS[Math.floor(n / 100)]} hundred`)
    n %= 100
    if (n === 0) return parts.join(' ')
  }
  if (n < 20) parts.push(UNITS[n]!)
  else parts.push(n % 10 === 0 ? TENS[n / 10]! : `${TENS[Math.floor(n / 10)]} ${UNITS[n % 10]}`)
  return parts.join(' ')
}

/** Écrit un entier positif en lettres anglaises (jusqu'à 999 999 ; au-delà, chiffre à chiffre). */
export function numberToWords(n: number): string {
  if (n >= 1_000_000)
    return String(n)
      .split('')
      .map((d) => UNITS[Number(d)])
      .join(' ')
  if (n < 1000) return below1000(n)
  const rest = n % 1000
  const head = `${below1000(Math.floor(n / 1000))} thousand`
  return rest === 0 ? head : `${head} ${below1000(rest)}`
}

function ordinalToWords(n: number): string {
  const words = numberToWords(n).split(' ')
  const last = words.pop()!
  return [...words, ordinalWord(last)].join(' ')
}

function expandToken(token: string): string {
  const irregular = IRREGULAR[token]
  if (irregular) return irregular
  for (const [suffix, expansion] of SUFFIXES) {
    if (token.endsWith(suffix) && token.length > suffix.length) {
      return token.slice(0, -suffix.length) + expansion
    }
  }
  if (token.endsWith("'s")) {
    const base = token.slice(0, -2)
    if (IS_AFTER.has(base)) return `${base} is`
  }
  return token
}

/**
 * Normalise une phrase en liste de mots : minuscules, apostrophes unifiées, contractions
 * dépliées, nombres en lettres, ponctuation retirée.
 */
export function normalize(text: string): string[] {
  const lowered = text
    .toLowerCase()
    .replace(/[\u2018\u2019\u02bc`\u00b4]/g, "'")
    // Les tirets séparent les mots (« twenty-one », « check-in »).
    .replace(/[-\u2010-\u2015]/g, ' ')
    // La reconnaissance écrit « $10 » ce qui se dit « ten dollars » (montants ronds seulement).
    .replace(/\$(\d+)(?![.,]?\d)/g, (_, d: string) => `${d} dollar${Number(d) === 1 ? '' : 's'}`)
    // Ordinaux en chiffres : « 10th » → « tenth ».
    .replace(/\b(\d+)(st|nd|rd|th)\b/g, (_, d: string) => ` ${ordinalToWords(Number(d))} `)
    .replace(/\d+/g, (d) => ` ${numberToWords(Number(d))} `)
  const words: string[] = []
  for (const raw of lowered.split(/\s+/)) {
    // Ponctuation retirée, sauf l'apostrophe interne qui porte la contraction.
    const token = raw.replace(/[^\p{L}\p{N}']/gu, '').replace(/^'+|'+$/g, '')
    if (!token) continue
    for (const word of expandToken(token).split(' ')) {
      const clean = word.replace(/'/g, '')
      if (clean) words.push(clean)
    }
  }
  return words
}

/**
 * Sous cette proximité, deux mots sont différents : le mot attendu compte comme manquant, et
 * le mot entendu comme un mot en trop.
 */
export const WORD_FLOOR = 0.5
/** Poids d'un mot en trop, rapporté à un mot attendu : les mots en trop pénalisent peu. */
export const EXTRA_WEIGHT = 0.5

/** Un mot de l'alternative, avec le mot écrit d'où il vient (une contraction en donne deux). */
interface Token {
  word: string
  raw: number
}

function tokenize(
  text: string,
  read: (piece: string) => string[] = normalize,
): { raw: string[]; tokens: Token[] } {
  const raw = text.split(/\s+/).filter(Boolean)
  const tokens: Token[] = []
  raw.forEach((piece, index) => {
    for (const word of read(piece)) tokens.push({ word, raw: index })
  })
  return { raw, tokens }
}

type Move = 'skip-expected' | 'extra' | 'pair' | 'merge' | 'split'

interface Alignment {
  /** Score de chaque mot attendu, 0 s'il manque. */
  scores: number[]
  /** Index des mots entendus rapprochés d'un mot attendu sans lui être égaux. */
  close: Set<number>
  /** Index des mots entendus rapprochés de chaque mot attendu ; vide s'il manque. */
  partners: number[][]
  /** Index des mots entendus en trop. */
  extras: number[]
}

/** Avantage du mot obligatoire dit tel quel, dans le choix de l'alignement ; pas dans le score. */
const ANCHOR = 0.5
/** Proximité, au moins, du mot appris dit à la place de sa forme fléchie. */
const BASE_SIMILARITY = 0.6

/**
 * Aligne les mots attendus sur les mots entendus, dans l'ordre : la plus longue sous-séquence
 * commune, étendue aux mots proches. Un mot attendu peut aussi répondre à deux mots entendus
 * collés (« lock out » pour « workout »), et deux mots attendus à un seul (« workout » pour
 * « work out »). Maximise la somme des proximités, puis minimise les mots en trop.
 */
function align(expected: string[], heard: string[], places: readonly Required[] = []): Alignment {
  const n = expected.length
  const m = heard.length
  const cache = new Map<string, number>()
  const sim = (a: string, b: string): number => {
    const key = `${a} ${b}`
    let value = cache.get(key)
    if (value === undefined) {
      value = wordSimilarity(a, b)
      if (value < WORD_FLOOR) value = 0
      cache.set(key, value)
    }
    return value
  }
  // Un homophone du mot obligatoire vaut ce mot, à sa place dans la phrase seulement
  const requiredAt = (i: number) => places.find((place) => place.at(i))
  const simAt = (i: number, word: string): number => {
    const required = requiredAt(i)
    if (!required) return sim(expected[i]!, word)
    if (required.same.has(word)) return 1
    // Le mot appris vaut toujours sa forme, même courte (« dig » pour « digging »)
    const base = required.length === 1 && required.accepted.has(word)
    return Math.max(sim(expected[i]!, word), base ? BASE_SIMILARITY : 0)
  }
  // Le mot obligatoire dit tel quel garde sa place : sans cet appui, un voisin écorché se l'attache
  const anchor = (i: number, word: string): number =>
    requiredAt(i) && (word === expected[i] || requiredAt(i)!.same.has(word)) ? ANCHOR : 0
  // Valeur d'un suffixe : somme des proximités, moins un millième par mot en trop
  const best = new Float64Array((n + 1) * (m + 1))
  const move: Move[] = Array.from({ length: (n + 1) * (m + 1) }, (): Move => 'skip-expected')
  const at = (i: number, j: number) => i * (m + 1) + j
  for (let i = n; i >= 0; i--) {
    for (let j = m; j >= 0; j--) {
      if (i === n && j === m) continue
      let value = -Infinity
      let choice: Move = 'skip-expected'
      const consider = (candidate: number, how: Move) => {
        if (candidate > value) {
          value = candidate
          choice = how
        }
      }
      if (i < n && j < m) {
        const s = simAt(i, heard[j]!)
        if (s > 0) consider(s + anchor(i, heard[j]!) + best[at(i + 1, j + 1)]!, 'pair')
        // Coller deux mots n'est permis que s'il fait mieux que chacun des deux seul
        if (j + 1 < m) {
          const glued = heard[j]! + heard[j + 1]!
          const merged = simAt(i, glued)
          // … ou si, collés, ils écrivent le mot obligatoire (« you all » pour « y'all »)
          const written = requiredAt(i)?.same.has(glued)
          if (written || merged > Math.max(s, simAt(i, heard[j + 1]!))) {
            consider(merged + anchor(i, glued) + best[at(i + 1, j + 2)]!, 'merge')
          }
        }
        if (i + 1 < n) {
          const split = sim(expected[i]! + expected[i + 1]!, heard[j]!)
          if (split > Math.max(s, simAt(i + 1, heard[j]!))) {
            consider(2 * split + best[at(i + 2, j + 1)]!, 'split')
          }
        }
      }
      if (i < n) consider(best[at(i + 1, j)]!, 'skip-expected')
      if (j < m) consider(best[at(i, j + 1)]! - 0.001, 'extra')
      best[at(i, j)] = value
      move[at(i, j)] = choice
    }
  }
  const scores = Array.from({ length: n }, () => 0)
  const close = new Set<number>()
  const partners: number[][] = Array.from({ length: n }, () => [])
  const extras: number[] = []
  let i = 0
  let j = 0
  while (i < n || j < m) {
    switch (move[at(i, j)]) {
      case 'pair': {
        const s = simAt(i, heard[j]!)
        scores[i] = s
        partners[i] = [j]
        if (s < 1) close.add(j)
        i += 1
        j += 1
        break
      }
      case 'merge': {
        const s = simAt(i, heard[j]! + heard[j + 1]!)
        scores[i] = s
        partners[i] = [j, j + 1]
        if (s < 1) close.add(j).add(j + 1)
        i += 1
        j += 2
        break
      }
      case 'split': {
        const s = sim(expected[i]! + expected[i + 1]!, heard[j]!)
        scores[i] = s
        scores[i + 1] = s
        partners[i] = [j]
        partners[i + 1] = [j]
        if (s < 1) close.add(j)
        i += 2
        j += 1
        break
      }
      case 'extra':
        extras.push(j)
        j += 1
        break
      default:
        i += 1
    }
  }
  return { scores, close, partners, extras }
}

/** Le mot obligatoire, repéré parmi les mots attendus. */
interface Required {
  form: string
  /** Place de son premier mot dans la phrase, et nombre de mots. */
  start: number
  length: number
  at(index: number): boolean
  /** Homophones, normalisés et collés. */
  same: ReadonlySet<string>
  /** Homophones de plus de deux mots (« do not know ») : l'alignement n'en colle que deux. */
  long: readonly string[][]
  /** Tout ce qui vaut le mot, normalisé et collé : la forme, ses homophones, le mot appris. */
  accepted: ReadonlySet<string>
  /** La patrouille, si ce mot est un indicatif : un nom ressemblant convient alors aussi. */
  flight?: Flight
}

/** Mots collés, pour comparer sans égard à la façon de les séparer (« round about »). */
const glue = (text: string) => normalize(text).join('')

function locate(expected: string[], word: RequiredWord): Required {
  const words = normalize(word.form)
  const start = expected.findIndex((_, i) => words.every((w, k) => expected[i + k] === w))
  // Une phrase sans son mot est une faute de contenu : mieux vaut le dire que tout accepter
  if (words.length === 0 || start < 0)
    throw new Error(`« ${word.form} » n'est pas dans « ${expected.join(' ')} »`)
  return placeAt(start, words, word)
}

/** Les indicatifs de la phrase : l'apprenant ne vole que sous le sien. */
function locateCallsigns(expected: string[]): Required[] {
  return callsignsIn(expected).map(({ index, flight }) => ({
    ...placeAt(index, [expected[index]!], { form: flight.name, homophones: flight.homophones }),
    flight,
  }))
}

function placeAt(start: number, words: string[], word: RequiredWord): Required {
  const spellings = (word.homophones ?? []).map(normalize)
  const same = new Set(spellings.map((words) => words.join('')))
  return {
    form: word.form,
    start,
    length: words.length,
    at: (index) => index >= start && index < start + words.length,
    same,
    long: spellings.filter((words) => words.length > 2),
    accepted: new Set([words.join(''), ...same, ...(word.base ? [glue(word.base)] : [])]),
  }
}

/** Relit le numéro qui suit l'indicatif attendu (« Ninja I ») : voir `callsign.ts`. */
function readCallsigns(tokens: Token[], places: readonly Required[]): Token[] {
  const flights = places.flatMap((place) => place.flight ?? [])
  if (flights.length === 0) return tokens
  return tokens.map(({ word, raw }, i) => ({
    word: readFlightNumber(word, tokens[i - 1]?.word, flights, WORD_FLOOR),
    raw,
  }))
}

/** Réunit en un seul mot entendu chaque homophone long d'un mot obligatoire (« don't know »). */
function joinLong(tokens: Token[], places: readonly Required[]): Token[] {
  let joined = tokens
  for (const words of places.flatMap((place) => place.long)) {
    const at = joined.findIndex((_, i) => words.every((w, k) => joined[i + k]?.word === w))
    if (at >= 0) {
      const whole = { ...joined[at]!, word: words.join('') }
      joined = [...joined.slice(0, at), whole, ...joined.slice(at + words.length)]
    }
  }
  return joined
}

/** Au plus ce nombre de mots en trop « à la place » du mot obligatoire ; au-delà, rien n'y répond. */
const MAX_REPLACING_EXTRA = 1

/**
 * Mots entendus entre ce qui répond aux mots voisins du mot obligatoire : c'est là qu'il devait
 * être. `found` dit s'il y est, et `same` si c'est par un homophone.
 */
function lookFor(
  required: Required,
  expected: string[],
  tokens: Token[],
  { partners }: Alignment,
): { found: boolean; same?: boolean; place: number[] } {
  const { start, length } = required
  const end = start + length
  const own = [...new Set(partners.slice(start, end).flat())]
  const said = own.map((index) => tokens[index]!.word).join('')
  // Un mot entendu peut répondre aussi au mot attendu d'à côté (« a lot » écrit « alot »)
  let whole = expected.slice(start, end).join('')
  const shares = (a: number, b: number) =>
    partners[a]?.length && partners[b]?.length && Math.max(...partners[a]!) === partners[b]![0]
  let shared = false
  if (shares(start - 1, start)) {
    whole = expected[start - 1]! + whole
    shared = true
  }
  if (shares(end - 1, end)) {
    whole += expected[end]!
    shared = true
  }
  const complete = partners.slice(start, end).every((p) => p.length > 0)
  if (complete && said === whole) return { found: true, place: own }
  if (!shared && required.accepted.has(said))
    return { found: true, same: required.same.has(said), place: own }
  if (!shared && required.flight && soundsLikeFlight(said, required.flight, WORD_FLOOR))
    return { found: true, place: own }

  const before = partners.slice(0, start).flat()
  const after = partners.slice(end).flat()
  const from = before.length > 0 ? Math.max(...before) + 1 : 0
  const to = after.length > 0 ? Math.min(...after) : tokens.length
  const place = Array.from({ length: Math.max(0, to - from) }, (_, k) => from + k)
  // Rien autour ne correspond, ou trop de mots : c'est une autre phrase, pas un mot pour un autre
  const elsewhere = expected.length > length && before.length + after.length === 0
  const tooLong = place.length > length + MAX_REPLACING_EXTRA
  return { found: false, place: elsewhere || tooLong ? own : place }
}

interface Scored {
  score: number
  scores: number[]
  heard: HeardWord[]
  lacking?: MatchResult['lacking']
}

function scoreAlignment(
  raw: string[],
  tokens: Token[],
  alignment: Alignment,
  expected: string[],
  places: readonly Required[],
): Scored {
  const { extras } = alignment
  const scores = [...alignment.scores]
  const close = new Set(alignment.close)
  let lacking: MatchResult['lacking']
  const looked = places.map((required) => ({
    required,
    ...lookFor(required, expected, tokens, alignment),
  }))
  for (const { required, same, place } of looked) {
    if (!same) continue
    // Une autre écriture de plusieurs mots (« See you » pour « See ya ») vaut l'expression entière
    scores.fill(1, required.start, required.start + required.length)
    for (const index of place) close.delete(index)
  }
  const total = scores.reduce((sum, s) => sum + s, 0)
  const closeRaw = new Set([...close].map((index) => tokens[index]!.raw))
  for (const { required, found, place } of looked) {
    if (found) continue
    const instead = [...new Set(place.map((index) => tokens[index]!.raw))]
    for (const index of instead) closeRaw.add(index)
    const text = instead.map((index) => trimPunctuation(raw[index]!)).join(' ')
    // Le mot appris passe devant l'indicatif : c'est lui que l'apprenant travaille
    lacking ??= { form: required.form, heard: text || null }
  }
  return {
    score: total / (scores.length + EXTRA_WEIGHT * extras.length),
    scores,
    heard: raw.map((text, index) => ({ text, close: closeRaw.has(index) })),
    lacking,
  }
}

function trimPunctuation(text: string): string {
  return text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
}

function scoreOne(expected: string[], alternative: string, places: readonly Required[]): Scored {
  const { raw, tokens: pieces } = tokenize(alternative)
  const tokens = joinLong(readCallsigns(pieces, places), places)
  const words = tokens.map((t) => t.word)
  return scoreAlignment(raw, tokens, align(expected, words, places), expected, places)
}

/**
 * Les nombres entendus sont ceux de l'attendu : aucun ne manque, aucun n'est en trop, aucun n'est
 * pris pour un autre. Un nombre et son homophone se valent, dans les deux sens (« for » et
 * « four », `numberSound`) ; un mot qui lui ressemble seulement (« night », « eight ») ne suffit pas.
 */
function numbersAgree(expected: string[], heard: string[], alignment: Alignment): boolean {
  const { partners, extras } = alignment
  if (extras.some((index) => numberSound(heard[index]!) !== undefined)) return false
  // Un mot entendu ne peut pas tenir lieu de deux mots attendus dont l'un est un nombre
  const shared = (i: number) =>
    [i - 1, i + 1].some((k) => partners[k]?.length && partners[k]![0] === partners[i]![0])
  return expected.every((word, i) => {
    const said = partners[i]!.map((index) => heard[index]!)
    if (!isNumberWord(word) && !said.some(isNumberWord)) return true
    return said.length === 1 && !shared(i) && numberSound(said[0]!) === numberSound(word)
  })
}

/**
 * Seconde lecture de ce qui a été entendu (voir `radio.ts`), ou `null` si elle n'a pas lieu d'être :
 * la phrase attendue n'épelle aucun nombre et l'écriture n'a rien à corriger, ou bien les nombres
 * entendus ne sont pas ceux de l'attendu. Elle ne valide donc jamais un mauvais nombre.
 */
function scoreRadio(
  expected: string[],
  alternative: string,
  places: readonly Required[],
): Scored | null {
  const plain = expected.map(plainWord)
  const spelled = spellsDigits(plain)
  if (!spelled && fixWriting(alternative) === alternative) return null
  const target = spelled ? plain : expected
  const spell = radioReader(target)
  const { raw, tokens: pieces } = tokenize(alternative, (piece) => {
    const words = normalize(spell(fixWriting(piece)))
    return spelled ? words.map(plainWord) : words
  })
  const tokens = joinLong(readCallsigns(pieces, places), places)
  const words = tokens.map((t) => t.word)
  const alignment = align(target, words, places)
  return numbersAgree(target, words, alignment)
    ? scoreAlignment(raw, tokens, alignment, target, places)
    : null
}

/** Mots qu'on peut dire devant le mot appris sans que ce soit déjà la phrase (« a close call »). */
const LEADING = new Set(['a', 'an', 'the', 'to'])

/** Le mot obligatoire dit seul, comme la phrase l'écrit ou comme on l'apprend ; sinon `undefined`. */
function saidAlone(word: RequiredWord, alternatives: readonly string[]): string | undefined {
  const forms = [word.form, ...(word.homophones ?? [])].map(glue)
  for (const alternative of alternatives) {
    const words = normalize(alternative)
    const said = [words.join('')]
    if (words.length > 1 && LEADING.has(words[0]!)) said.push(words.slice(1).join(''))
    if (said.some((text) => forms.includes(text))) return word.form
    if (word.base && said.includes(glue(word.base))) return word.base
  }
  return undefined
}

/**
 * Compare la phrase attendue aux alternatives reconnues et garde la meilleure.
 * Chaque alternative a une seconde lecture quand les nombres s'y prêtent (voir `scoreRadio`).
 * Validée si son score atteint `threshold` (voir `THRESHOLDS`) et, avec `required`, si ce mot y
 * est : lui, un homophone ou le mot appris. Un mot seulement ressemblant ne suffit pas, même en
 * exigence souple. Une phrase qui porte un indicatif (« Ninja one ») le demande aussi : un nom
 * écorché passe, celui d'une autre patrouille non.
 * Entre deux alternatives, celle qui valide la phrase passe devant.
 */
export function matchUtterance(
  expected: string,
  alternatives: string[],
  threshold: number = DEFAULT_THRESHOLD,
  required?: RequiredWord,
): MatchResult {
  const { tokens } = tokenize(expected)
  const target = tokens.map((token) => token.word)
  const written = tokens.map((token) => token.raw)
  if (target.length === 0) return { score: 0, ok: false, missing: [] }
  // La première alternative sert de départ : même sans aucun mot retrouvé, l'apprenant voit ce
  // que l'app a entendu
  let best: Scored | null = null
  const places = [...(required ? [locate(target, required)] : []), ...locateCallsigns(target)]
  // Un score à un cheveu de 1 est un score parfait (arrondis du calcul)
  const rounded = (value: number) => Math.round(value * 1e6) / 1e6
  const passes = (s: Scored) => !s.lacking && rounded(s.score) >= threshold
  const keep = (candidate: Scored | null) => {
    if (!candidate) return
    const gain = best ? Number(passes(candidate)) - Number(passes(best)) : 1
    if (gain > 0 || (gain === 0 && candidate.score > best!.score)) best = candidate
  }
  for (const alternative of alternatives) {
    keep(scoreOne(target, alternative, places))
    keep(scoreRadio(target, alternative, places))
  }
  const kept: Scored = best ?? {
    score: 0,
    scores: target.map(() => 0),
    heard: [],
    lacking: places[0] && { form: places[0].form, heard: null },
  }
  const ok = passes(kept)
  const alone = ok || !required ? undefined : saidAlone(required, alternatives)
  return {
    score: rounded(kept.score),
    ok,
    // Une contraction (« they'd ») donne deux mots attendus : un seul mot écrit
    missing: [...new Set(written.filter((_, index) => kept.scores[index] === 0))],
    heard: kept.heard,
    ...(kept.lacking ? { lacking: kept.lacking } : {}),
    ...(alone === undefined ? {} : { alone }),
  }
}
