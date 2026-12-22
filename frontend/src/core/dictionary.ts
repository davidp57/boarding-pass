// Exercice « Dictionnaire » (lot DICO, voir docs/architecture.md, « Dictionnaire ») : choix des
// mots par palier de rareté ou langage familier, filtre sur la prononciation, tirage qui mêle
// révisions et mots nouveaux. Pur : ni Vue ni navigateur ; le hasard vient d'une graine.

import type { Word } from '@/types/generated/theme'
import type { VocabularyWord } from '@/types/generated/vocabulary'

import { drawSeeded } from './bonus/shuffle'
import type { Theme } from './levels'
import type { RequiredWord } from './match'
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

/** Mot d'un paquet de cartes ; ceux du dictionnaire disent où ils sont dans leur phrase. */
export type DeckWord = Word & Pick<VocabularyWord, 'form' | 'homophones'>

/** Le mot appris, à dire absolument quand l'exercice fait dire sa phrase d'exemple. */
export function requiredWord(word: DeckWord): RequiredWord {
  return {
    form: word.form ?? word.en,
    base: word.en,
    homophones: word.homophones ?? [],
  }
}

/**
 * La phrase d'exemple en trois morceaux : avant le mot, le mot tel qu'elle l'écrit, après.
 * `null` si le mot n'y est pas (le validateur du contenu et un test l'excluent).
 */
export function splitExample(word: DeckWord): [string, string, string] | null {
  const form = (word.form ?? word.en).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // Pas de lookbehind : Safari ne le connaît que depuis la 16.4, et l'app entière ne se chargerait pas
  const found = new RegExp(`(^|[^\\w'’-])(${form})(?![\\w'’-])`, 'i').exec(word.example.en)
  if (!found) return null
  const start = found.index + found[1]!.length
  const end = start + found[2]!.length
  return [word.example.en.slice(0, start), found[2]!, word.example.en.slice(end)]
}

/** Ce que l'activité Mots lit de son thème. */
export type WordDeck = Pick<Theme, 'id' | 'title' | 'level'> & { words: readonly DeckWord[] }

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
