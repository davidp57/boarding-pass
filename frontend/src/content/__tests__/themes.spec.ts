import { describe, expect, it } from 'vitest'

import { getTheme, themes } from '../themes'

describe('catalogue des thèmes', () => {
  it('charge chaque fichier de content/themes', () => {
    expect(themes.map((theme) => theme.id)).toEqual([
      'diablo4-coop',
      'kdramas',
      'sport-solo',
      'travel-airport-hotel',
    ])
  })

  it('donne accès au contenu typé', () => {
    const travel = getTheme('travel-airport-hotel')
    expect(travel?.schemaVersion).toBe(1)
    expect(travel?.words.length).toBeGreaterThan(0)
    expect(travel?.dialogues[0]?.roles.some((role) => role.learner)).toBe(true)
  })

  it('renvoie undefined pour un thème inconnu', () => {
    expect(getTheme('nowhere')).toBeUndefined()
  })
})
