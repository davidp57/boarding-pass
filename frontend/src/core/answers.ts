// Règles de réponse des activités : réponse orale juste, questions du quiz d'écoute.
// Pur : les composants les appellent et n'en recodent rien.

import { drawSeeded } from './bonus/shuffle'

/** Mots de ce texte, en minuscules et sans accent. */
function plainWords(text: string): string[] {
  const plain = text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
  return plain.match(/[a-z0-9]+/g) ?? []
}

/**
 * La traduction contient la réponse : « bus », « hôtel », ou son verbe (« bluffer »). Le contenu n'a ce cas que pour de vrais
 * mots français (le validateur refuse le reste) ; « Comment dit-on en anglais ? » les évite.
 */
export function givesAway(word: { en: string; fr: string }): boolean {
  const answer = plainWords(word.en.replace(/^to /, '')).join(' ')
  const meaning = ` ${plainWords(word.fr).join(' ')} `
  return [answer, `${answer.replace(/e$/, '')}er`].some((given) => meaning.includes(` ${given} `))
}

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

/**
 * « Je l'ai dit » au quiz inverse : après un silence au micro, rien ne montre que l'apprenant
 * connaissait la réponse, qu'il ne voit pas encore. Un silence n'enlève rien à une phrase validée
 * ensuite au micro.
 */
export function claimedAnswerOk(micFailures: number, silences: number): boolean {
  return micFailures === 0 && silences === 0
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
  /** Du français vers l'anglais : ne tire pas les mots que leur traduction donne, s'il en reste assez. */
  reverse?: boolean
  /** Traduction accordée au genre du profil. */
  translate: (fr: string) => string
}

/**
 * Questions du quiz d'écoute : chacune propose quatre sens différents une fois accordés, le bon
 * et d'autres mots du thème. Une même graine donne toujours le même tirage.
 */
export function quizQuestions<W extends { en: string; fr: string }>(
  draw: QuizDraw<W>,
): QuizQuestion<W>[] {
  const { pool, seed, translate } = draw
  const asked = draw.reverse ? pool.filter((word) => !givesAway(word)) : pool
  const words = draw.words
    ? drawSeeded(draw.words, draw.words.length, seed)
    : drawSeeded(asked.length >= draw.count ? asked : pool, draw.count, seed)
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
