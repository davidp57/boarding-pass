// Lecture radio des nombres (voir docs/architecture.md, « Nombres dits chiffre par chiffre »).
// À la radio, « 1013 » se dit « one zero one three », mais la reconnaissance écrit « 1013 », que
// la normalisation lit « one thousand thirteen ». Quand la phrase attendue épelle des chiffres,
// le comparateur essaie une seconde lecture où chaque nombre entendu prend les mots de l'attendu,
// à une condition : que ses chiffres soient exactement ceux de l'attendu, dans l'ordre.

import { ordinalWord, TENS, UNITS } from './numbers'

// Formes radio : le mot dit, et le mot courant qu'écrit la reconnaissance.
const RADIO_FORMS = new Map([
  ['tree', 'three'],
  ['fife', 'five'],
  ['niner', 'nine'],
  ['point', 'decimal'],
])

const DIGITS = new Map(UNITS.slice(0, 10).map((word, digit) => [word, String(digit)]))
const TEENS = new Map(UNITS.slice(10).map((word, index) => [word, String(index + 10)]))
const ROUND_TENS = new Map(TENS.map((word, tens) => [word, tens] as const).filter(([word]) => word))
const SCALES = ['hundred', 'thousand', 'million', 'billion', 'dozen']
const CARDINALS = [...UNITS, ...ROUND_TENS.keys(), ...SCALES]
const NUMBER_WORDS = new Set([...CARDINALS, ...CARDINALS.map(ordinalWord), 'decimal'])

// Mots courants qui se prononcent comme un nombre, ou presque (« for ») : la reconnaissance écrit
// l'un pour l'autre.
const HOMOPHONES = new Map([
  ['won', 'one'],
  ['to', 'two'],
  ['too', 'two'],
  ['for', 'four'],
  ['ate', 'eight'],
  ['oh', 'zero'],
])

/** Un mot sous sa forme courante : « niner » → « nine », « point » → « decimal ». */
export function plainWord(word: string): string {
  return RADIO_FORMS.get(word) ?? word
}

/** Le mot, sous sa forme courante, écrit un nombre, un ordinal ou une partie de nombre. */
export function isNumberWord(word: string): boolean {
  return NUMBER_WORDS.has(word)
}

/** Le nombre que l'on entend dans ce mot : lui-même, ou celui dont il est l'homophone. */
export function numberSound(word: string): string | undefined {
  return isNumberWord(word) ? word : HOMOPHONES.get(word)
}

/** La phrase (mots courants) épelle un nombre : au moins deux chiffres de suite. */
export function spellsDigits(words: readonly string[]): boolean {
  return words.some((word, i) => DIGITS.has(word) && DIGITS.has(words[i + 1] ?? ''))
}

/**
 * Corrige l'écriture de la reconnaissance : « 4,000 » est un seul nombre, et « Q&H » est QNH, le
 * calage altimétrique, dont le « n » s'entend « and ».
 */
export function fixWriting(text: string): string {
  return text
    .replace(/\d[\d,.]*/g, (run) =>
      /^\d{1,3}(,\d{3})+[,.]?$/.test(run) ? run.replace(/,(?=\d)/g, '') : run,
    )
    .replace(/\bq&h(?![a-z])/gi, 'QNH ')
}

/** Un morceau de nombre de l'attendu : les chiffres qui l'écrivent, et les mots qui le disent. */
interface Piece {
  digits: string
  words: string
}

/**
 * Suites de nombres de l'attendu, coupées à chaque autre mot : « zero four five forty » donne
 * `0`, `4`, `5`, `40`. « hundred » et « thousand » coupent aussi : ces nombres-là ne s'épellent
 * pas, leur lecture ordinaire suffit.
 */
function numberPieces(words: readonly string[]): (Piece | null)[] {
  const pieces: (Piece | null)[] = []
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!
    const next = words[i + 1] ?? ''
    const tens = ROUND_TENS.get(word)
    const digits = DIGITS.get(word) ?? TEENS.get(word)
    if (tens !== undefined && DIGITS.has(next) && next !== 'zero') {
      pieces.push({ digits: `${tens}${DIGITS.get(next)}`, words: `${word} ${next}` })
      i += 1
    } else if (tens !== undefined) pieces.push({ digits: `${tens}0`, words: word })
    else if (digits !== undefined) pieces.push({ digits, words: word })
    else if (word === 'decimal') pieces.push({ digits: '.', words: word })
    else pieces.push(null)
  }
  return pieces
}

/**
 * Prépare la seconde lecture pour une phrase attendue (mots courants, voir `plainWord`).
 * La fonction rendue réécrit les nombres d'un texte entendu, morceau par morceau et dans l'ordre :
 * elle avance dans l'attendu, pour que « 270-20 » donne « two seven zero » puis « twenty », même
 * si « two zero » est épelé plus loin. Un nombre qui n'est pas dans l'attendu garde sa lecture
 * ordinaire, sans rien perdre : ses zéros en tête et son point se disent (« 07 », « 1.2 »).
 */
export function radioReader(expected: readonly string[]): (text: string) => string {
  const pieces = numberPieces(expected)
  let position = 0
  const spell = (digits: string): string | null => {
    for (let start = position; start < pieces.length; start++) {
      let written = ''
      const words: string[] = []
      for (let end = start; end < pieces.length && written.length < digits.length; end++) {
        const piece = pieces[end]
        if (!piece) break
        written += piece.digits
        words.push(piece.words)
        if (written === digits) {
          position = end + 1
          return words.join(' ')
        }
      }
    }
    return null
  }
  // Un chiffre seul se lit déjà bien : il fait seulement avancer dans l'attendu
  const pass = (digit: string) => {
    const next = pieces.findIndex((piece, i) => i >= position && piece !== null)
    if (pieces[next]?.digits === digit) position = next + 1
    return digit
  }
  const readOther = (digits: string) =>
    digits.startsWith('0') || digits.includes('.')
      ? digits
          .replace(/^0+(?=\d)/, (zeros) => 'zero '.repeat(zeros.length))
          .replace('.', ' decimal ')
      : digits
  return (text) =>
    text.replace(/\d+(?:\.\d+)?(?:(?:st|nd|rd|th)\b)?/gi, (found) => {
      // Un ordinal (« 11th ») n'est jamais épelé
      if (/\D$/.test(found)) return found
      return found.length === 1 ? pass(found) : ` ${spell(found) ?? readOther(found)} `
    })
}
