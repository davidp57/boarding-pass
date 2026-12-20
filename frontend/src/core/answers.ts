// Règles de réponse des activités : réponse orale juste, questions du quiz d'écoute.
// Pur : les composants les appellent et n'en recodent rien.

import { drawSeeded } from './bonus/shuffle'

/** Propositions d'une question du quiz d'écoute. */
export const OPTION_COUNT = 4

/**
 * Une réponse orale compte comme juste si elle a été validée sans échec au micro avant : au
 * micro du premier coup, ou par « Je l'ai dit » sans échec préalable.
 * Vaut pour une révision (`word_reviewed`) et pour le quiz inverse (`quiz_answered`).
 */
export function spokenAnswerOk(micFailures: number): boolean {
  return micFailures === 0
}

export interface QuizQuestion<W> {
  word: W
  /** Sens proposés, déjà accordés, dont celui du mot, mélangés. */
  options: string[]
  /** Le bon sens, accordé. */
  answer: string
}

export interface QuizDraw<W> {
  /** Mots du thème : les autres propositions en sont tirées. */
  pool: readonly W[]
  /** Mots interrogés, dans l'ordre ; par défaut, `count` mots tirés du thème. */
  words?: readonly W[]
  count: number
  seed: string
  /** Traduction accordée au genre du profil. */
  translate: (fr: string) => string
}

/**
 * Questions du quiz d'écoute : chacune propose quatre sens différents une fois accordés, le bon
 * et d'autres mots du thème. Une même graine donne toujours le même tirage.
 */
export function quizQuestions<W extends { fr: string }>(draw: QuizDraw<W>): QuizQuestion<W>[] {
  const { pool, seed, translate } = draw
  const words = draw.words
    ? drawSeeded(draw.words, draw.words.length, seed)
    : drawSeeded(pool, draw.count, seed)
  return words.map((word, n) => {
    const answer = translate(word.fr)
    const options = [answer]
    for (const other of drawSeeded(pool, pool.length, `${seed}/${n}`)) {
      if (options.length === OPTION_COUNT) break
      const meaning = translate(other.fr)
      if (!options.includes(meaning)) options.push(meaning)
    }
    return { word, options: drawSeeded(options, options.length, `${seed}/${n}/order`), answer }
  })
}
