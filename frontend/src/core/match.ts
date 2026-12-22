// Comparateur de phrases reconnues (voir docs/architecture.md, « Vérification vocale »).
// Compare la phrase attendue aux alternatives de la reconnaissance vocale, mot à mot,
// après une normalisation appliquée des deux côtés. Un mot écorché (« walkout » pour
// « workout ») compte selon sa proximité (`phonetic.ts`) ; le seuil dépend de l'exigence choisie.

import { TENS, UNITS } from './numbers'
import { wordSimilarity } from './phonetic'
import {
  closestNumbers,
  fixWriting,
  isNumberWord,
  plainWord,
  radioReader,
  spellsDigits,
} from './radio'

/** Un mot de ce que l'app a entendu, tel que la reconnaissance l'a écrit. */
export interface HeardWord {
  text: string
  /** Mot proche d'un mot attendu sans lui être égal : écorché, à mettre en valeur. */
  close: boolean
}

export interface MatchResult {
  /** Proximité de la meilleure alternative, entre 0 et 1 (1 : tous les mots exacts). */
  score: number
  ok: boolean
  /** Mots attendus (normalisés) absents de la meilleure alternative, pour les surligner. */
  missing: string[]
  /** La meilleure alternative, mot à mot ; absente quand un juge ne compare pas de phrase. */
  heard?: HeardWord[]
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

const ORDINAL_IRREGULAR: Record<string, string> = {
  one: 'first',
  two: 'second',
  three: 'third',
  five: 'fifth',
  eight: 'eighth',
  nine: 'ninth',
  twelve: 'twelfth',
}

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
  let ordinal = ORDINAL_IRREGULAR[last]
  if (!ordinal) ordinal = last.endsWith('y') ? `${last.slice(0, -1)}ieth` : `${last}th`
  return [...words, ordinal].join(' ')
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

/**
 * Aligne les mots attendus sur les mots entendus, dans l'ordre : la plus longue sous-séquence
 * commune, étendue aux mots proches. Un mot attendu peut aussi répondre à deux mots entendus
 * collés (« lock out » pour « workout »), et deux mots attendus à un seul (« workout » pour
 * « work out »). Maximise la somme des proximités, puis minimise les mots en trop.
 */
function align(expected: string[], heard: string[]): Alignment {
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
        const s = sim(expected[i]!, heard[j]!)
        if (s > 0) consider(s + best[at(i + 1, j + 1)]!, 'pair')
        // Coller deux mots n'est permis que s'il fait mieux que chacun des deux seul
        if (j + 1 < m) {
          const merged = sim(expected[i]!, heard[j]! + heard[j + 1]!)
          if (merged > Math.max(s, sim(expected[i]!, heard[j + 1]!))) {
            consider(merged + best[at(i + 1, j + 2)]!, 'merge')
          }
        }
        if (i + 1 < n) {
          const split = sim(expected[i]! + expected[i + 1]!, heard[j]!)
          if (split > Math.max(s, sim(expected[i + 1]!, heard[j]!))) {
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
        const s = sim(expected[i]!, heard[j]!)
        scores[i] = s
        partners[i] = [j]
        if (s < 1) close.add(j)
        i += 1
        j += 1
        break
      }
      case 'merge': {
        const s = sim(expected[i]!, heard[j]! + heard[j + 1]!)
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

interface Scored {
  score: number
  scores: number[]
  heard: HeardWord[]
}

function scoreAlignment(raw: string[], tokens: Token[], alignment: Alignment): Scored {
  const { scores, close, extras } = alignment
  const total = scores.reduce((sum, s) => sum + s, 0)
  const closeRaw = new Set([...close].map((index) => tokens[index]!.raw))
  return {
    score: total / (scores.length + EXTRA_WEIGHT * extras.length),
    scores,
    heard: raw.map((text, index) => ({ text, close: closeRaw.has(index) })),
  }
}

function scoreOne(expected: string[], alternative: string): Scored {
  const { raw, tokens } = tokenize(alternative)
  const words = tokens.map((t) => t.word)
  return scoreAlignment(raw, tokens, align(expected, words))
}

/**
 * Proximité minimale d'un mot ordinaire qui tient lieu de nombre : « for » vaut « four » (0,75),
 * « or » non (0,5).
 */
const NUMBER_FLOOR = 0.75

/**
 * Les nombres entendus sont ceux de l'attendu : aucun ne manque, aucun n'est en trop, aucun n'est
 * pris pour un autre. Un mot ordinaire peut tenir lieu de nombre (« for » pour « four »), mais une
 * seule fois, et seulement pour le nombre dont il est le plus proche : « to » vaut « two », pas
 * « eight ».
 */
function numbersAgree(expected: string[], heard: string[], alignment: Alignment): boolean {
  const { scores, partners, extras } = alignment
  if (extras.some((index) => isNumberWord(heard[index]!))) return false
  return expected.every((word, i) => {
    const isNumber = isNumberWord(word)
    if (isNumber && scores[i]! < NUMBER_FLOOR) return false
    if (isNumber && [i - 1, i + 1].some((k) => partners[k]?.[0] === partners[i]![0])) return false
    const said = partners[i]!.map((index) => heard[index]!)
    if (said.some(isNumberWord)) {
      // Deux nombres différents ; « too » entendu « two » a le même son, ce n'en est pas un autre
      return scores[i] === 1
    }
    return !isNumber || closestNumbers(said.join('')).includes(word)
  })
}

/**
 * Seconde lecture de ce qui a été entendu (voir `radio.ts`), ou `null` si elle n'a pas lieu d'être :
 * la phrase attendue n'épelle aucun nombre et l'écriture n'a rien à corriger, ou bien les nombres
 * entendus ne sont pas ceux de l'attendu. Elle ne valide donc jamais un mauvais nombre.
 */
function scoreRadio(expected: string[], alternative: string): Scored | null {
  const plain = expected.map(plainWord)
  const spelled = spellsDigits(plain)
  if (!spelled && fixWriting(alternative) === alternative) return null
  const target = spelled ? plain : expected
  const spell = spelled ? radioReader(plain) : (text: string) => text
  const { raw, tokens } = tokenize(alternative, (piece) => {
    const words = normalize(spell(fixWriting(piece)))
    return spelled ? words.map(plainWord) : words
  })
  const words = tokens.map((t) => t.word)
  const alignment = align(target, words)
  return numbersAgree(target, words, alignment) ? scoreAlignment(raw, tokens, alignment) : null
}

/**
 * Compare la phrase attendue aux alternatives reconnues et garde la meilleure.
 * Chaque alternative a une seconde lecture quand les nombres s'y prêtent (voir `scoreRadio`).
 * Validée si son score atteint `threshold` (voir `THRESHOLDS`).
 */
export function matchUtterance(
  expected: string,
  alternatives: string[],
  threshold: number = DEFAULT_THRESHOLD,
): MatchResult {
  const target = normalize(expected)
  if (target.length === 0) return { score: 0, ok: false, missing: [] }
  // La première alternative sert de départ : même sans aucun mot retrouvé, l'apprenant voit ce
  // que l'app a entendu
  let best: Scored | null = null
  for (const alternative of alternatives) {
    const result = scoreOne(target, alternative)
    if (!best || result.score > best.score) best = result
    const radio = scoreRadio(target, alternative)
    if (radio && radio.score > best.score) best = radio
  }
  best ??= { score: 0, scores: target.map(() => 0), heard: [] }
  // Un score à un cheveu de 1 est un score parfait (arrondis du calcul)
  const score = Math.round(best.score * 1e6) / 1e6
  return {
    score,
    ok: score >= threshold,
    missing: target.filter((_, index) => best.scores[index] === 0),
    heard: best.heard,
  }
}
