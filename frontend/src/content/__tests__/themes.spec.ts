import { describe, expect, it } from 'vitest'

import { everyLevel } from './files'
import { createCatalog } from '../catalog'
import '@/content/__tests__/loaded'
import { getAllLevels, getTheme, getThemeFile, themes } from '../themes'

describe('catalogue des thèmes', () => {
  it('charge chaque fichier de content/themes', () => {
    // Les quatre premiers thèmes : un thème ajouté (lot CONTENU-2) entre sans toucher ce test
    expect(themes.map((theme) => theme.id)).toEqual(
      expect.arrayContaining(['diablo4-coop', 'kdramas', 'sport-solo', 'travel-airport-hotel']),
    )
  })

  it('donne accès au contenu typé, niveau par niveau', () => {
    expect(getThemeFile('travel-airport-hotel', {})?.schemaVersion).toBe(2)
    const travel = getTheme('travel-airport-hotel', {})
    expect(travel?.level).toBe('beginner')
    expect(travel?.words.length).toBeGreaterThan(0)
    expect(travel?.dialogues[0]?.roles.some((role) => role.learner)).toBe(true)
  })

  it('ouvre le niveau joué du profil, ou celui demandé s’il est écrit', () => {
    expect(getTheme('kdramas', { level: 'advanced' })?.level).toBe('advanced')
    expect(getTheme('kdramas', {}, 'intermediate')?.level).toBe('intermediate')
    expect(getTheme('kdramas', {}, 'beginner')?.level).toBe('beginner')
    // Un niveau demandé mais pas écrit ne s'ouvre pas
    const kdramas = getThemeFile('kdramas', {})!
    const beginnerOnly = createCatalog([
      { ...kdramas, levels: { beginner: kdramas.levels.beginner } },
    ])
    expect(beginnerOnly.getTheme('kdramas', { level: 'advanced' })?.level).toBe('beginner')
    expect(beginnerOnly.getTheme('kdramas', {}, 'advanced')).toBeUndefined()
  })

  it('retrouve un mot de n’importe quel niveau', () => {
    const all = getAllLevels('kdramas', {})!
    const levels = ['beginner', 'intermediate', 'advanced'] as const
    const total = levels.reduce(
      (sum, level) => sum + getTheme('kdramas', {}, level)!.words.length,
      0,
    )
    expect(all.words.length).toBe(total)
    expect(everyLevel.map((t) => `${t.id}/${t.level}`)).toEqual(
      expect.arrayContaining(['kdramas/beginner', 'kdramas/intermediate', 'kdramas/advanced']),
    )
  })

  it('renvoie undefined pour un thème inconnu', () => {
    expect(getTheme('nowhere', {})).toBeUndefined()
    expect(getThemeFile('nowhere', {})).toBeUndefined()
    expect(getAllLevels('nowhere', {})).toBeUndefined()
  })
})
