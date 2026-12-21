import { describe, expect, it } from 'vitest'

import { everyLevel, getAllLevels, getTheme, getThemeFile, themes } from '../themes'

describe('catalogue des thèmes', () => {
  it('charge chaque fichier de content/themes', () => {
    // Les quatre premiers thèmes : un thème ajouté (lot CONTENU-2) entre sans toucher ce test
    expect(themes.map((theme) => theme.id)).toEqual(
      expect.arrayContaining(['diablo4-coop', 'kdramas', 'sport-solo', 'travel-airport-hotel']),
    )
  })

  it('donne accès au contenu typé, niveau par niveau', () => {
    expect(getThemeFile('travel-airport-hotel')?.schemaVersion).toBe(2)
    const travel = getTheme('travel-airport-hotel')
    expect(travel?.level).toBe('beginner')
    expect(travel?.words.length).toBeGreaterThan(0)
    expect(travel?.dialogues[0]?.roles.some((role) => role.learner)).toBe(true)
  })

  it('ouvre le niveau joué du profil, ou celui demandé s’il est écrit', () => {
    // Les quatre thèmes n'ont encore que le niveau débutant : c'est lui qu'on joue
    expect(getTheme('kdramas', { level: 'advanced' })?.level).toBe('beginner')
    expect(getTheme('kdramas', {}, 'advanced')).toBeUndefined()
    expect(getTheme('kdramas', {}, 'beginner')?.level).toBe('beginner')
  })

  it('retrouve un mot de n’importe quel niveau', () => {
    const all = getAllLevels('kdramas')!
    expect(all.words.length).toBe(getTheme('kdramas')!.words.length)
    expect(everyLevel.map((t) => `${t.id}/${t.level}`)).toContain('kdramas/beginner')
  })

  it('renvoie undefined pour un thème inconnu', () => {
    expect(getTheme('nowhere')).toBeUndefined()
    expect(getThemeFile('nowhere')).toBeUndefined()
    expect(getAllLevels('nowhere')).toBeUndefined()
  })
})
