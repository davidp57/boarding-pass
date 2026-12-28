import { describe, expect, it } from 'vitest'

import { levenshtein, phoneticSimilarity, vowelGroups, wordSimilarity } from '../phonetic'

describe('phonetic', () => {
  it('levenshtein compte les lettres à changer', () => {
    expect(levenshtein('workout', 'walkout')).toBe(2)
    expect(levenshtein('', 'abc')).toBe(3)
    expect(levenshtein('same', 'same')).toBe(0)
  })

  it('compte les groupes de voyelles prononcés', () => {
    expect(vowelGroups('please')).toEqual(['ea'])
    expect(vowelGroups('police')).toEqual(['o', 'i'])
    expect(vowelGroups('yellow')).toEqual(['e', 'o'])
    expect(vowelGroups('gym')).toEqual(['i'])
    expect(vowelGroups('table')).toEqual(['a', 'e'])
  })

  it('le son ne rapproche pas deux mots de syllabes différentes', () => {
    expect(phoneticSimilarity('please', 'police')).toBe(0)
  })

  it('un homophone est un mot exact', () => {
    expect(wordSimilarity('gym', 'jim')).toBe(1)
  })

  it('« th » dit « t » reste une erreur', () => {
    expect(wordSimilarity('thank', 'tank')).toBeLessThan(0.9)
  })
})
