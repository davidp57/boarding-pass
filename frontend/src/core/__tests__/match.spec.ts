import { describe, expect, it } from 'vitest'

import { matchUtterance, normalize, numberToWords } from '../match'

describe('normalize', () => {
  it('déplie les contractions', () => {
    expect(normalize("I'd like a room")).toEqual(['i', 'would', 'like', 'a', 'room'])
    expect(normalize("What's your name?")).toEqual(['what', 'is', 'your', 'name'])
    expect(normalize("I can't, I won't, I don't")).toEqual(
      'i can not i will not i do not'.split(' '),
    )
    expect(normalize('I cannot')).toEqual(['i', 'can', 'not'])
    expect(normalize("We're here, they've left, you'll see, I'm ok")).toEqual(
      'we are here they have left you will see i am ok'.split(' '),
    )
  })

  it('unifie les apostrophes typographiques', () => {
    expect(normalize('I\u2019d like it\u2019s')).toEqual(normalize("I'd like it's"))
  })

  it('garde le possessif', () => {
    expect(normalize("The receptionist's key")).toEqual(['the', 'receptionists', 'key'])
  })

  it('écrit les nombres en lettres', () => {
    expect(normalize('3 nights')).toEqual(['three', 'nights'])
    expect(normalize('the 10th floor')).toEqual(['the', 'tenth', 'floor'])
    expect(normalize('room 21')).toEqual(['room', 'twenty', 'one'])
    expect(normalize('twenty-one')).toEqual(['twenty', 'one'])
  })

  it('retire ponctuation, casse et crochets de trous', () => {
    expect(normalize('[Hello]! Do you have a [reservation]?')).toEqual(
      'hello do you have a reservation'.split(' '),
    )
  })
})

describe('numberToWords', () => {
  it.each([
    [0, 'zero'],
    [7, 'seven'],
    [15, 'fifteen'],
    [40, 'forty'],
    [99, 'ninety nine'],
    [100, 'one hundred'],
    [305, 'three hundred five'],
    [2026, 'two thousand twenty six'],
  ])('%i → %s', (n, words) => {
    expect(numberToWords(n)).toBe(words)
  })
})

describe('matchUtterance', () => {
  it("« I'd like a room » valide « I would like a room »", () => {
    const result = matchUtterance('I would like a room', ["I'd like a room"])
    expect(result).toEqual({ score: 1, ok: true, missing: [] })
  })

  it('« like room » ne valide pas « I would like a room » (40 %)', () => {
    const result = matchUtterance('I would like a room', ['like room'])
    expect(result.score).toBeCloseTo(0.4)
    expect(result.ok).toBe(false)
    expect(result.missing).toEqual(['i', 'would', 'a'])
  })

  it('la ponctuation et la casse ne changent jamais le score', () => {
    const expected = 'Is breakfast included?'
    const variants = [
      'is breakfast included',
      'IS BREAKFAST INCLUDED',
      'Is, breakfast... included!',
      'is breakfast',
      'IS BREAKFAST?!',
    ]
    const scores = variants.map((v) => matchUtterance(expected, [v]).score)
    expect(scores).toEqual([1, 1, 1, 2 / 3, 2 / 3])
  })

  it('garde la meilleure alternative', () => {
    const result = matchUtterance('Where is the elevator', [
      'where is the alligator',
      'where is the elevator',
    ])
    expect(result.score).toBe(1)
  })

  it("valide à partir de 70 %, dans l'ordre", () => {
    // 7 mots sur 10 retrouvés.
    const expected = 'one two three four five six seven eight nine ten'
    expect(matchUtterance(expected, ['one two three four five six seven']).ok).toBe(true)
    expect(matchUtterance(expected, ['one two three four five six']).ok).toBe(false)
    // Le désordre ne compte que la plus longue sous-séquence.
    expect(matchUtterance('a b c d', ['d c b a']).score).toBe(0.25)
  })

  it("une phrase d'un seul mot demande ce mot exactement", () => {
    expect(matchUtterance('Hello!', ['hello']).ok).toBe(true)
    expect(matchUtterance('Hello!', ['hello there']).ok).toBe(false)
    expect(matchUtterance('Hello!', ['yellow']).ok).toBe(false)
    expect(matchUtterance('please', ['please', 'peas']).score).toBe(1)
  })

  it('sans alternative, rien ne valide', () => {
    expect(matchUtterance('thank you', [])).toEqual({
      score: 0,
      ok: false,
      missing: ['thank', 'you'],
    })
  })
})
