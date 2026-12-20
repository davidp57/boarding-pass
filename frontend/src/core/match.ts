// Comparateur de phrases reconnues (voir docs/architecture.md, « Vérification vocale »).
// Compare la phrase attendue aux alternatives de la reconnaissance vocale, mot à mot,
// après une normalisation appliquée des deux côtés.

export interface MatchResult {
  /** Part des mots attendus retrouvés dans l'ordre, entre 0 et 1, sur la meilleure alternative. */
  score: number
  ok: boolean
  /** Mots attendus (normalisés) absents de la meilleure alternative, pour les surligner. */
  missing: string[]
}

export const MATCH_THRESHOLD = 0.7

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

const UNITS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
]
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']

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

/** Indices des mots attendus qui font partie d'une plus longue sous-séquence commune. */
function lcsMatchedIndices(expected: string[], heard: string[]): Set<number> {
  const rows = expected.length + 1
  const cols = heard.length + 1
  const table = new Uint16Array(rows * cols)
  for (let i = expected.length - 1; i >= 0; i--) {
    for (let j = heard.length - 1; j >= 0; j--) {
      table[i * cols + j] =
        expected[i] === heard[j]
          ? table[(i + 1) * cols + j + 1]! + 1
          : Math.max(table[(i + 1) * cols + j]!, table[i * cols + j + 1]!)
    }
  }
  const matched = new Set<number>()
  let i = 0
  let j = 0
  while (i < expected.length && j < heard.length) {
    if (expected[i] === heard[j]) {
      matched.add(i)
      i++
      j++
    } else if (table[(i + 1) * cols + j]! >= table[i * cols + j + 1]!) {
      i++
    } else {
      j++
    }
  }
  return matched
}

function scoreOne(expected: string[], heard: string[]): { score: number; matched: Set<number> } {
  if (expected.length === 1) {
    // Un seul mot attendu : il doit être dit seul, exactement.
    const exact = heard.length === 1 && heard[0] === expected[0]
    return { score: exact ? 1 : 0, matched: exact ? new Set([0]) : new Set() }
  }
  const matched = lcsMatchedIndices(expected, heard)
  return { score: matched.size / expected.length, matched }
}

/** Compare la phrase attendue aux alternatives reconnues et garde la meilleure. */
export function matchUtterance(expected: string, alternatives: string[]): MatchResult {
  const target = normalize(expected)
  if (target.length === 0) return { score: 0, ok: false, missing: [] }
  let best = { score: 0, matched: new Set<number>() }
  for (const alternative of alternatives) {
    const result = scoreOne(target, normalize(alternative))
    if (result.score > best.score) best = result
  }
  return {
    score: best.score,
    ok: best.score >= MATCH_THRESHOLD,
    missing: target.filter((_, index) => !best.matched.has(index)),
  }
}
