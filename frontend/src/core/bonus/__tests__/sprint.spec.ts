import { describe, expect, it } from 'vitest'

import type { Word } from '@/types/generated/theme'

import { beatsRecord, drawSprint, SPRINT_SIZE, sprintTime } from '../sprint'

const word = (id: string, kind: Word['kind']): Word => ({
  id,
  kind,
  en: id,
  fr: id,
  pron: id,
  example: { en: id, fr: id },
})

describe('phrase la plus rapide', () => {
  const theme = {
    words: [
      word('x', 'word'),
      ...['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => word(id, 'phrase')),
    ] satisfies Word[],
  }

  it('tire 5 expressions différentes, toujours les mêmes pour une graine', () => {
    const series = drawSprint(theme, 'seed-1')
    expect(series).toHaveLength(SPRINT_SIZE)
    expect(new Set(series).size).toBe(SPRINT_SIZE)
    expect(series).not.toContain('x')
    expect(drawSprint(theme, 'seed-1')).toEqual(series)
  })

  it('complète avec des mots seuls quand les expressions manquent', () => {
    const few = { words: [word('a', 'phrase'), word('x', 'word'), word('y', 'word')] }
    expect(drawSprint(few, 's').sort()).toEqual(['a', 'x', 'y'])
  })

  it('mesure le temps en millisecondes et écarte les temps pas crédibles', () => {
    expect(sprintTime(1000, 2234.4)).toBe(1234)
    expect(sprintTime(1000, 1100)).toBeNull()
    expect(sprintTime(0, 120_000)).toBeNull()
  })

  it('un premier temps n’est pas un record battu', () => {
    expect(beatsRecord(undefined, 900)).toBe(false)
    expect(beatsRecord(1000, 900)).toBe(true)
    expect(beatsRecord(1000, 1000)).toBe(false)
  })
})
