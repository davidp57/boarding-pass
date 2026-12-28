import { describe, expect, it } from 'vitest'

import { files } from '@/content/__tests__/files'

import {
  allLevels,
  levelsOf,
  nextLevel,
  playLevel,
  pronDisplay,
  targetLevel,
  themeAt,
  type Leveled,
} from '../levels'

const level = { words: [{ id: 'a' }] }
const onlyBeginner: Leveled<typeof level> = { id: 'b', levels: { beginner: level } }
const onlyAdvanced: Leveled<typeof level> = { id: 'adv', levels: { advanced: level } }
const beginnerAndAdvanced: Leveled<typeof level> = {
  id: 'ba',
  levels: { beginner: level, advanced: level },
}
const all: Leveled<typeof level> = {
  id: 'all',
  levels: { beginner: level, intermediate: level, advanced: level },
}

describe('niveaux d’un thème', () => {
  it('liste les niveaux écrits dans l’ordre', () => {
    expect(levelsOf(beginnerAndAdvanced)).toEqual(['beginner', 'advanced'])
    expect(nextLevel('beginner')).toBe('intermediate')
    expect(nextLevel('advanced')).toBeUndefined()
  })

  it('vise le niveau du profil, ou celui du thème monté s’il est plus haut', () => {
    expect(targetLevel('x', {})).toBe('beginner')
    expect(targetLevel('x', { level: 'intermediate' })).toBe('intermediate')
    expect(targetLevel('x', { level: 'beginner', themeLevels: { x: 'advanced' } })).toBe('advanced')
    // Le profil monté plus haut que le thème l'emporte
    expect(targetLevel('x', { level: 'advanced', themeLevels: { x: 'intermediate' } })).toBe(
      'advanced',
    )
    expect(targetLevel('y', { level: 'beginner', themeLevels: { x: 'advanced' } })).toBe('beginner')
  })

  it('joue le niveau visé s’il est écrit, sinon le plus proche en dessous, sinon au-dessus', () => {
    expect(playLevel(all, { level: 'intermediate' })).toBe('intermediate')
    expect(playLevel(onlyBeginner, { level: 'advanced' })).toBe('beginner')
    expect(playLevel(beginnerAndAdvanced, { level: 'intermediate' })).toBe('beginner')
    expect(playLevel(onlyAdvanced, { level: 'beginner' })).toBe('advanced')
    expect(playLevel({ id: 'vide', levels: {} }, {})).toBeUndefined()
  })

  it('affiche la prononciation en débutant, la cache en intermédiaire, l’omet en avancé', () => {
    expect(pronDisplay('beginner')).toBe('shown')
    expect(pronDisplay('intermediate')).toBe('hidden')
    expect(pronDisplay('advanced')).toBe('none')
  })

  it('donne un thème à un niveau, et tous les niveaux bout à bout', () => {
    const file = files.find((t) => t.id === 'travel-airport-hotel')!
    const beginner = themeAt(file, 'beginner')!
    expect(beginner.level).toBe('beginner')
    expect(beginner.title).toBe(file.title)
    expect(beginner.words).toBe(file.levels.beginner!.words)
    expect(
      themeAt({ ...file, levels: { beginner: file.levels.beginner } }, 'advanced'),
    ).toBeUndefined()

    const twoLevels = {
      ...file,
      levels: {
        beginner: file.levels.beginner,
        intermediate: { ...file.levels.beginner!, words: [] },
      },
    }
    const merged = allLevels(twoLevels as unknown as typeof file)
    expect(merged.words).toHaveLength(file.levels.beginner!.words.length)
    expect(merged.dialogues).toHaveLength(2 * file.levels.beginner!.dialogues.length)
  })
})
