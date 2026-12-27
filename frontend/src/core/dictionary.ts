// Exercice « Dictionnaire » (lot DICO, voir docs/architecture.md, « Dictionnaire ») : choix des
// mots par palier de rareté ou langage familier, filtre sur la prononciation, tirage qui mêle
// révisions et mots nouveaux, recherche, avancement et carnet. Pur : ni Vue ni navigateur ; le
// hasard vient d'une graine.

import type { VocabularyWord } from '@/types/generated/vocabulary'

import { drawSeeded } from './bonus/shuffle'
import type { DeckWord, WordDeck } from './sentence'
import { accorder } from './state/accorder'
import type { WordProgress } from './state'

export type { VocabularyWord }

/**
 * `themeId` des mots du dictionnaire dans le journal. Ce n'est pas un thème : le validateur
 * refuse un thème de ce nom (`DICTIONARY_ID` de `backend/content/vocabulary.py`).
 */
export const DICTIONARY_ID = 'dictionary'
export const DICTIONARY_TITLE = 'Dictionnaire'

/** Mots d'un tirage, au plus. */
export const DRAW_SIZE = 10
/** Révisions dues d'un tirage, au plus, tant qu'il reste des mots nouveaux pour le compléter. */
export const DRAW_REVIEWS = 5
/**
 * Score de prononciation (0 à 1) à partir duquel un mot est « difficile à prononcer ».
 * À la moitié de l'échelle, un seul piège majeur suffit (un *th*, une lettre muette).
 */
export const HARD_PRONUNCIATION = 0.5

export const RARITIES = [1, 2, 3, 4, 5] as const
/** Ce que l'apprenant choisit : un palier de rareté, ou le langage familier (UK, US, général). */
export type DictionaryChoice = (typeof RARITIES)[number] | 'slang'
export const DICTIONARY_CHOICES: readonly DictionaryChoice[] = [...RARITIES, 'slang']

/** Étiquette d'un mot familier ; un mot standard n'en a pas. */
export const REGISTER_LABELS: Record<VocabularyWord['register'], string | null> = {
  standard: null,
  informal: 'Familier',
  uk: 'UK',
  us: 'US',
}

/** Partie d'un mot que lisent le choix et le tirage. */
export type DrawableWord = Pick<VocabularyWord, 'id' | 'register' | 'rarity'> & {
  pronunciation: Pick<VocabularyWord['pronunciation'], 'score'>
}

type Progress = Readonly<Record<string, WordProgress>>

/** Clé d'un mot du dictionnaire dans `GameState.words`. */
export function dictionaryKey(wordId: string): string {
  return `${DICTIONARY_ID}/${wordId}`
}

function isDue(progress: WordProgress | undefined, today: string): progress is WordProgress {
  return progress !== undefined && progress.due <= today
}

/** Mots du choix ; avec `hardOnly`, seulement ceux difficiles à prononcer. */
export function selectWords<T extends DrawableWord>(
  words: readonly T[],
  choice: DictionaryChoice,
  hardOnly: boolean,
): T[] {
  return words.filter(
    (word) =>
      (choice === 'slang' ? word.register !== 'standard' : word.rarity === choice) &&
      (!hardOnly || word.pronunciation.score >= HARD_PRONUNCIATION),
  )
}

/** Nombre de mots de cette liste déjà dits : ils ont une boîte de révision. */
export function countSaid(
  words: readonly Pick<VocabularyWord, 'id'>[],
  progress: Progress,
): number {
  return words.filter((word) => progress[dictionaryKey(word.id)] !== undefined).length
}

/**
 * Mots du carnet, dans son ordre (`GameState.notebook`). Une clé sans mot est passée : un mot
 * retiré du dictionnaire, ou d'un paquet que cette version de l'app ne connaît pas.
 */
export function notebookWords<T extends Pick<VocabularyWord, 'id'>>(
  words: readonly T[],
  notebook: readonly string[],
): T[] {
  const byKey = new Map(words.map((word) => [dictionaryKey(word.id), word]))
  return notebook.flatMap((key) => byKey.get(key) ?? [])
}

/** Nombre de mots de cette liste à revoir aujourd'hui. */
export function countDue(
  words: readonly Pick<VocabularyWord, 'id'>[],
  progress: Progress,
  today: string,
): number {
  return words.filter((word) => isDue(progress[dictionaryKey(word.id)], today)).length
}

/** Mots du dictionnaire à revoir aujourd'hui, d'après le journal seul (sans charger la liste). */
export function dueInJournal(progress: Progress, today: string): number {
  return Object.values(progress).filter((p) => p.themeId === DICTIONARY_ID && isDue(p, today))
    .length
}

export interface DictionaryDraw<T> {
  /** Mots tirés, dans l'ordre où ils se jouent. */
  words: T[]
  /** Parmi eux, ceux dus en révision : ils produisent `word_reviewed`, les autres `word_said`. */
  reviewIds: Set<string>
}

/**
 * Tire jusqu'à `DRAW_SIZE` mots de `pool` (déjà filtré) : `DRAW_REVIEWS` révisions dues, les plus
 * en retard d'abord, et des mots nouveaux au hasard. Quand un côté manque, l'autre complète ;
 * quand les deux manquent, des mots déjà vus et pas encore dus complètent à leur tour.
 * Une liste plus courte que le tirage se joue en entier.
 */
export function drawDictionary<T extends Pick<VocabularyWord, 'id'>>(
  pool: readonly T[],
  progress: Progress,
  today: string,
  seed: string,
): DictionaryDraw<T> {
  const of = (word: T) => progress[dictionaryKey(word.id)]
  // Mélange d'abord, tri ensuite : à retard égal, l'ordre reste au hasard
  const mixed = drawSeeded(pool, pool.length, `${seed}/words`)
  const due = mixed
    .filter((word) => isDue(of(word), today))
    .sort((a, b) => of(a)!.due.localeCompare(of(b)!.due))
  const fresh = mixed.filter((word) => !of(word))
  const later = mixed.filter((word) => of(word) && !isDue(of(word), today))

  const reviews = due.slice(0, Math.max(DRAW_REVIEWS, DRAW_SIZE - fresh.length))
  const drawn = [...reviews, ...fresh, ...later].slice(0, DRAW_SIZE)
  return {
    words: drawSeeded(drawn, drawn.length, `${seed}/order`),
    reviewIds: new Set(reviews.map((word) => word.id)),
  }
}

/**
 * Le tirage vu comme un paquet de cartes pour l'activité Mots. Le niveau `beginner` ne sert qu'à
 * afficher la prononciation figurée : un mot rare en a au moins autant besoin qu'un mot de base.
 */
export function dictionaryDeck(words: readonly VocabularyWord[]): WordDeck & { words: DeckWord[] } {
  return {
    id: DICTIONARY_ID,
    title: DICTIONARY_TITLE,
    level: 'beginner',
    words: words.map(({ id, en, fr, phonetic, example, form, homophones }) => ({
      id,
      kind: en.includes(' ') ? 'phrase' : 'word',
      en,
      fr,
      pron: phonetic,
      example,
      form,
      homophones,
    })),
  }
}

// Recherche : dans le mot anglais et dans sa traduction, par début de mot.

/** Un texte sans casse, sans accents et sans ligatures (« Œuf » → « oeuf »). */
function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

const SEPARATORS = /[^a-z0-9]+/

/** Mots d'un texte saisi : apostrophe (droite ou courbe), trait d'union et espace séparent. */
function tokens(text: string): string[] {
  return fold(text).split(SEPARATORS).filter(Boolean)
}

/** Mots d'un texte de la liste ; « heads-up » y est aussi d'un seul tenant, « headsup ». */
function searchable(text: string): string[] {
  const joined = fold(text)
    .split(/\s+/)
    .map((chunk) => chunk.split(SEPARATORS).filter(Boolean))
    .filter((parts) => parts.length > 1)
    .map((parts) => parts.join(''))
  return [...tokens(text), ...joined]
}

const GENRES = ['m', 'f', 'neutre'] as const

export interface SearchEntry<T> {
  word: T
  en: string[]
  fr: string[]
  /** Le mot anglais, et chaque sens de la traduction, pour classer les résultats. */
  phraseEn: string
  sensesFr: string[]
}

/** Prépare la liste pour `searchWords` : à faire une fois, pas à chaque lettre. */
export function searchIndex<T extends Pick<VocabularyWord, 'en' | 'fr'>>(
  words: readonly T[],
): SearchEntry<T>[] {
  return words.map((word) => {
    // Toutes les formes accordées se cherchent : « fatiguée » comme « fatigué »
    const fr = [...new Set(GENRES.map((genre) => accorder(word.fr, genre)))]
    return {
      word,
      en: searchable(word.en),
      fr: fr.flatMap(searchable),
      phraseEn: tokens(word.en).join(' '),
      // « voler (dérober) » : la précision entre parenthèses ne fait pas partie du sens
      sensesFr: fr
        .flatMap((text) => text.replace(/\([^)]*\)/g, '').split(/[,;]/))
        .map((sense) => tokens(sense).join(' ')),
    }
  })
}

/** Un article ou un « to » en tête : la liste n'en a presque jamais (« maison », « steal »). */
const LEADING = new Set(['le', 'la', 'l', 'les', 'un', 'une', 'des', 'du', 'the', 'a', 'an', 'to'])

/** Rang d'un résultat, le plus petit d'abord ; `null` si le mot ne répond pas. */
function searchRank<T>(entry: SearchEntry<T>, query: string[], phrases: string[]): number | null {
  const matches = (text: string[]) => query.every((q) => text.some((t) => t.startsWith(q)))
  const en = matches(entry.en)
  if (!en && !matches(entry.fr)) return null
  const some = (test: (phrase: string) => boolean) => phrases.some(test)
  if (some((phrase) => entry.phraseEn === phrase)) return 0
  if (some((phrase) => entry.sensesFr.includes(phrase))) return 1
  if (some((phrase) => entry.phraseEn.startsWith(phrase))) return 2
  if (some((phrase) => entry.sensesFr.some((sense) => sense.startsWith(phrase)))) return 3
  return en ? 4 : 5
}

/**
 * Mots dont l'anglais ou la traduction contient un début de mot pour chaque mot cherché, les plus
 * proches d'abord ; à égalité, dans l'ordre du dictionnaire. Un article ou un « to » en tête ne
 * compte que pour le classement, dès qu'un autre mot le suit. `null` quand il n'y a rien à chercher.
 */
export function searchWords<T>(index: readonly SearchEntry<T>[], query: string): T[] | null {
  const wanted = tokens(query)
  if (wanted.length === 0) return null
  const kept = wanted.length > 1 && LEADING.has(wanted[0]!) ? wanted.slice(1) : wanted
  const phrases = [wanted.join(' '), kept.join(' ')]
  return index
    .flatMap((entry) => {
      const rank = searchRank(entry, kept, phrases)
      return rank === null ? [] : [{ word: entry.word, rank }]
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ word }) => word)
}
