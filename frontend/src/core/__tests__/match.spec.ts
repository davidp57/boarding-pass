import { describe, expect, it } from 'vitest'

import {
  matchUtterance,
  normalize,
  numberToWords,
  resolveStrictness,
  THRESHOLDS,
  type Strictness,
} from '../match'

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

  it('lit un montant comme il se dit', () => {
    expect(normalize('Only $10.')).toEqual(['only', 'ten', 'dollars'])
    expect(normalize('$1')).toEqual(['one', 'dollar'])
    expect(normalize('$3.50').join(' ')).not.toContain('dollar')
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
    expect(result).toMatchObject({ score: 1, ok: true, missing: [] })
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
    expect(scores.map((s) => s.toFixed(3))).toEqual(['1.000', '1.000', '1.000', '0.667', '0.667'])
  })

  it('garde la meilleure alternative', () => {
    const result = matchUtterance('Where is the elevator', [
      'where is the alligator',
      'where is the elevator',
    ])
    expect(result.score).toBe(1)
  })

  it('un mot manquant vaut 0, dans la moyenne des mots attendus', () => {
    const expected = 'one two three four five six seven eight nine ten'
    expect(matchUtterance(expected, ['one two three four five six seven']).score).toBeCloseTo(0.7)
    // Le désordre : un seul mot aligné, trois en trop qui pèsent chacun un demi-mot
    expect(matchUtterance('a b c d', ['d c b a']).score).toBeCloseTo(1 / 5.5)
  })

  it('les mots en trop pénalisent peu', () => {
    expect(matchUtterance('Hello!', ['hello']).score).toBe(1)
    expect(matchUtterance('Hello!', ['hello there']).score).toBeCloseTo(2 / 3)
    expect(matchUtterance('Thank you very much', ['well thank you very much']).score).toBeCloseTo(
      4 / 4.5,
    )
    expect(matchUtterance('please', ['please', 'peas']).score).toBe(1)
  })

  it('rien de retrouvé : rend quand même ce qui a été entendu', () => {
    const result = matchUtterance('I have a reservation', ['banana split'])
    expect(result.score).toBe(0)
    expect(result.heard?.map((w) => w.text)).toEqual(['banana', 'split'])
  })

  it('sans alternative, rien ne valide', () => {
    expect(matchUtterance('thank you', [])).toEqual({
      score: 0,
      ok: false,
      missing: ['thank', 'you'],
      heard: [],
    })
  })

  it('rend ce qui a été entendu, mots écorchés marqués, tels que la reconnaissance les a écrits', () => {
    const result = matchUtterance('I do a workout every morning', [
      "I'd do a lock out every morning",
    ])
    expect(result.heard).toEqual([
      { text: "I'd", close: false },
      { text: 'do', close: false },
      { text: 'a', close: false },
      { text: 'lock', close: true },
      { text: 'out', close: true },
      { text: 'every', close: false },
      { text: 'morning', close: false },
    ])
  })
})

/** Accepté à chaque exigence, dans l'ordre souple, normale, stricte. */
function verdicts(expected: string, heard: string): boolean[] {
  const levels: Strictness[] = ['lenient', 'normal', 'strict']
  return levels.map((level) => matchUtterance(expected, [heard], THRESHOLDS[level]).ok)
}

describe('tolérance de prononciation (seuils calibrés)', () => {
  it.each([
    // Mots seuls : [attendu, entendu, souple, normale, stricte]
    ['workout', 'walkout', true, false, false],
    ['workout', 'lock out', true, false, false],
    ['hello', 'yellow', true, false, false],
    ['please', 'police', false, false, false],
    ['gym', 'jim', true, true, true],
    ['thank', 'tank', true, true, false],
    ['three', 'tree', true, true, false],
    ['seat', 'sit', true, false, false],
    ['coffee', 'copy', false, false, false],
    ['bill', 'beer', false, false, false],
  ])('%s / %s', (expected, heard, lenient, normal, strict) => {
    expect(verdicts(expected, heard)).toEqual([lenient, normal, strict])
  })

  it.each([
    // Phrases des thèmes, un ou deux mots écorchés
    ['Excuse me, is this seat free?', 'excuse me is this sit free', true, true, true],
    ['Excuse me, is this seat free?', 'skews me is this sit three', true, false, false],
    ['Can I have the bill, please?', 'can I have the bell please', true, true, true],
    ['Can I have the bill, please?', 'can I have the beer police', false, false, false],
    ['I would like a room for two nights', 'I would like a rum for tree nights', true, true, false],
    ['Thank you very much', 'thank you', false, false, false],
  ])('%s / %s', (expected, heard, lenient, normal, strict) => {
    expect(verdicts(expected, heard)).toEqual([lenient, normal, strict])
  })
})

describe('resolveStrictness', () => {
  it('en automatique, suit le niveau du profil', () => {
    expect(resolveStrictness('auto', 'beginner')).toBe('lenient')
    expect(resolveStrictness('auto', 'intermediate')).toBe('normal')
    expect(resolveStrictness('auto', 'advanced')).toBe('strict')
    expect(resolveStrictness(undefined, undefined)).toBe('lenient')
  })

  it('un choix imposé passe avant le niveau', () => {
    expect(resolveStrictness('strict', 'beginner')).toBe('strict')
    expect(resolveStrictness('lenient', 'advanced')).toBe('lenient')
  })
})
