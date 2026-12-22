import { describe, expect, it } from 'vitest'

import { isIsolatedWord } from '../dictionary'
import { THRESHOLDS, type Strictness } from '../match'
import { marginScore, matchWord } from '../word'

const judge = (margin: number | null, heard: string, strictness: Strictness) =>
  matchWord('sheep', { margin, heard }, THRESHOLDS[strictness])

describe('marginScore', () => {
  it('place les marges -2, 0 et 2 sur les trois seuils d’exigence', () => {
    expect(marginScore(-2)).toBe(THRESHOLDS.lenient)
    expect(marginScore(0)).toBe(THRESHOLDS.normal)
    expect(marginScore(2)).toBe(THRESHOLDS.strict)
  })

  it('reste entre 0 et 1, et vaut 0 quand autre chose a été dit', () => {
    expect(marginScore(10)).toBe(1)
    expect(marginScore(-40)).toBe(0)
    expect(marginScore(null)).toBe(0)
  })
})

describe('matchWord', () => {
  it('le mot loin devant ses voisins passe partout, sans mot à corriger', () => {
    for (const strictness of ['lenient', 'normal', 'strict'] as const)
      expect(judge(5, 'sheep', strictness)).toEqual({ score: 1, ok: true, missing: [], heard: [] })
  })

  it('un voisin à peine devant passe en souple seulement, et se montre', () => {
    const lenient = judge(-1, 'ship', 'lenient')
    expect(lenient.ok).toBe(true)
    expect(lenient.score).toBeLessThan(1)
    expect(lenient.heard).toEqual([{ text: 'ship', close: true }])
    expect(judge(-1, 'ship', 'normal').ok).toBe(false)
  })

  it('un voisin nettement devant est refusé partout', () => {
    for (const strictness of ['lenient', 'normal', 'strict'] as const)
      expect(judge(-5, 'ship', strictness).ok).toBe(false)
  })

  it('le mot à peine devant son voisin est refusé en stricte, sans faux « J’ai entendu »', () => {
    expect(judge(1, 'sheep', 'normal').ok).toBe(true)
    expect(judge(1, 'sheep', 'strict')).toMatchObject({ ok: false, heard: [] })
  })

  it('autre chose : refusé, le mot manque, et ce qui a été entendu se montre', () => {
    expect(judge(null, 'Good morning.', 'lenient')).toEqual({
      score: 0,
      ok: false,
      missing: ['sheep'],
      heard: [
        { text: 'Good', close: false },
        { text: 'morning.', close: false },
      ],
    })
  })
})

describe('isIsolatedWord', () => {
  it('un mot seul du dictionnaire, ni une expression ni un mot de thème', () => {
    expect(isIsolatedWord('dictionary', 'sheep')).toBe(true)
    expect(isIsolatedWord('dictionary', 'no worries')).toBe(false)
    expect(isIsolatedWord('travel', 'sheep')).toBe(false)
  })
})
