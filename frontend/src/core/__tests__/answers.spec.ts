import { describe, expect, it } from 'vitest'

import { OPTION_COUNT, quizQuestions, spokenAnswerOk } from '../answers'

const word = (id: string, fr: string) => ({ id, fr })
const pool = [
  word('hello', 'bonjour'),
  word('hi', 'bonjour'),
  word('room', 'chambre'),
  word('key', 'clé'),
  word('please', 's’il vous plaît'),
  word('tired', '{fatigué|fatiguée|fatigué·e}'),
]
const translate = (fr: string) => fr.replace(/\{([^|]*)\|([^|]*)\|([^}]*)\}/, '$2')

describe('spokenAnswerOk', () => {
  it('juste sans échec au micro, fausse après un échec', () => {
    expect(spokenAnswerOk(0)).toBe(true)
    expect(spokenAnswerOk(1)).toBe(false)
    expect(spokenAnswerOk(3)).toBe(false)
  })
})

describe('quizQuestions', () => {
  it('propose quatre sens distincts une fois accordés, dont le bon, tous du thème', () => {
    const meanings = new Set(pool.map((w) => translate(w.fr)))
    for (const seed of ['a', 'b', 'c', 'd', 'e']) {
      for (const question of quizQuestions({ pool, count: 6, seed, translate })) {
        expect(question.options).toHaveLength(OPTION_COUNT)
        expect(new Set(question.options).size).toBe(OPTION_COUNT)
        expect(question.options).toContain(question.answer)
        expect(question.answer).toBe(translate(question.word.fr))
        for (const option of question.options) expect(meanings.has(option)).toBe(true)
      }
    }
    // Les accolades d'accord ne passent jamais telles quelles
    const all = quizQuestions({ pool, count: 6, seed: 'x', translate }).flatMap((q) => q.options)
    expect(all.some((o) => o.includes('{'))).toBe(false)
  })

  it('tire `count` mots du thème, ou interroge les mots donnés', () => {
    expect(quizQuestions({ pool, count: 3, seed: 's', translate })).toHaveLength(3)
    const given = [pool[2]!, pool[3]!]
    const questions = quizQuestions({ pool, words: given, count: 5, seed: 's', translate })
    expect(questions.map((q) => q.word.id).sort()).toEqual(['key', 'room'])
  })

  it('donne toujours le même tirage pour une graine', () => {
    expect(quizQuestions({ pool, count: 4, seed: 'g', translate })).toEqual(
      quizQuestions({ pool, count: 4, seed: 'g', translate }),
    )
  })
})
