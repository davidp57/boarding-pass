// Ce que l'apprenant dit pour un mot : sa phrase d'exemple, où le mot appris est obligatoire (voir
// docs/architecture.md, « Dire la phrase »). Vaut pour les thèmes et pour le dictionnaire. Pur.

import type { Word } from '@/types/generated/theme'
import type { VocabularyWord } from '@/types/generated/vocabulary'

import type { Theme } from './levels'
import { normalize, type RequiredWord } from './match'

/** Mot d'un paquet de cartes, d'un thème ou du dictionnaire, avec sa place dans sa phrase. */
export type DeckWord = Omit<Word, 'form' | 'homophones'> &
  Pick<VocabularyWord, 'form' | 'homophones'>

/** Ce que l'activité Mots lit de son thème. */
export type WordDeck = Pick<Theme, 'id' | 'title' | 'level'> & { words: readonly DeckWord[] }

/** Mots écrits, au moins, d'une expression qui se dit seule quand elle est déjà une phrase. */
export const MIN_OWN_SENTENCE = 3

/** Le mot appris, à dire absolument dans sa phrase d'exemple. */
export function requiredWord(word: DeckWord): RequiredWord {
  return {
    form: word.form ?? word.en,
    // « to » n'est là que pour dire que c'est un verbe : « drop » suffit quand la phrase dit « dropped »
    base: word.form ? word.en.replace(/^to /, '') : word.en,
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

/**
 * Le « mot » est déjà une phrase : trois mots au moins, et une phrase entière de son exemple.
 * « I need a potion » dans « Help! I need a potion! » : le reste de l'exemple n'y ajoute rien.
 */
function isOwnSentence(word: DeckWord): boolean {
  // Mots écrits : « I'm sorry » n'en a que deux, trop peu pour être bien reconnu
  if (word.en.split(/\s+/).length < MIN_OWN_SENTENCE) return false
  const own = normalize(word.en).join(' ')
  const sentences = word.example.en.match(/[^.!?…]+/g) ?? []
  return sentences.some((sentence) => normalize(sentence).join(' ') === own)
}

/** Ce que l'apprenant dit pour un mot. */
export interface Utterance {
  /** Texte anglais à dire ; il a toujours son fichier audio. */
  text: string
  /** Mot obligatoire ; absent quand l'expression se dit seule : toute la phrase compte alors. */
  required?: RequiredWord
  /** La phrase autour du mot appris, pour le mettre en valeur ou le cacher ; absente de même. */
  parts?: [string, string, string]
}

/** La phrase d'exemple et son mot obligatoire, ou l'expression seule si elle est déjà une phrase. */
export function utterance(word: DeckWord): Utterance {
  if (isOwnSentence(word)) return { text: word.en }
  return {
    text: word.example.en,
    required: requiredWord(word),
    parts: splitExample(word) ?? [word.example.en, '', ''],
  }
}

/**
 * Mots qu'une phrase glisse dans l'expression apprise, et que rien ne laisse deviner : « give her a
 * ride » pour « to give someone a ride », « my cup of tea » dit avec « really ».
 */
const GIVEN = new Set(
  (
    'me you him her it us them my your his our their ' + 'a the best bit been really well righthand'
  ).split(' '),
)

/** Un morceau de la forme apprise : à trouver (`hidden`), ou montré. */
export interface ClozePiece {
  text: string
  hidden: boolean
}

/**
 * La forme `form` (le morceau du milieu d'`Utterance.parts`) découpée pour la phrase à trou : ce que
 * l'apprenant doit trouver, et les mots de `GIVEN` absents de l'expression apprise, qu'on lui montre.
 */
export function cloze(en: string, form: string): ClozePiece[] {
  const learned = new Set(normalize(en))
  const pieces: ClozePiece[] = []
  // Les espaces suivent leur voisin de gauche : les morceaux recollés redonnent la forme
  for (const text of form.match(/\S+\s*/g) ?? []) {
    const plain = normalize(text).join(' ')
    const hidden = learned.has(plain) || !GIVEN.has(plain)
    const last = pieces[pieces.length - 1]
    if (last?.hidden === hidden) last.text += text
    else pieces.push({ text, hidden })
  }
  return pieces
}
