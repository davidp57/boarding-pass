import { describe, expect, it } from 'vitest'

import { answered, isDone, retry, startRound, succeed } from '../challenge'

const questions = [
  { en: 'One?', fr: 'Un ?' },
  { en: 'Two?', fr: 'Deux ?' },
]

describe('manche du défi', () => {
  it('compte les questions réussies du premier coup', () => {
    let round = startRound(questions)
    round = succeed(succeed(round))
    expect(isDone(round)).toBe(true)
    expect(round.first).toBe(2)
  })

  it('remet une question « Encore » en fin de file, sans la compter au premier coup', () => {
    let round = retry(startRound(questions))
    expect(round.queue.map((q) => q.en)).toEqual(['Two?', 'One?'])
    expect(answered(round)).toBe(0)
    round = succeed(succeed(round))
    expect(isDone(round)).toBe(true)
    expect(round.first).toBe(1)
  })

  it('ne change rien quand il n’y a plus de question', () => {
    const round = succeed(succeed(startRound(questions)))
    expect(succeed(round)).toBe(round)
    expect(retry(round)).toBe(round)
  })
})
