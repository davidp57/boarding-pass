import { describe, expect, it } from 'vitest'

import { everyLevel } from '@/content/__tests__/files'

import { COUCH_CARD_SIZE, drawCouchCard } from '../couch'
import { nextShadowingPass, isAutomaticPass } from '../shadowing'

describe('carte de mission canapé', () => {
  const withCouch = everyLevel.filter((t) => t.couchMission)

  it('existe pour Diablo 4 et Voyage', () => {
    expect(withCouch.map((t) => t.id)).toEqual(
      expect.arrayContaining(['diablo4-coop', 'travel-airport-hotel']),
    )
  })

  it('tire 5 phrases différentes du thème, les mêmes pour un profil, un jour et un thème', () => {
    for (const theme of withCouch) {
      const card = drawCouchCard(theme, 'profil-1', '2026-12-20')!
      expect(card).toHaveLength(COUCH_CARD_SIZE)
      expect(new Set(card).size).toBe(COUCH_CARD_SIZE)
      for (const id of card) expect(theme.words.some((w) => w.id === id)).toBe(true)
      expect(drawCouchCard(theme, 'profil-1', '2026-12-20')).toEqual(card)
    }
  })

  it('change d’un jour à l’autre', () => {
    const theme = withCouch.find((t) => t.id === 'diablo4-coop')!
    const days = ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23'].map((day) =>
      drawCouchCard(theme, 'profil-1', day)!.join(),
    )
    expect(new Set(days).size).toBeGreaterThan(1)
  })

  it('n’existe pas sans mission canapé dans le thème', () => {
    expect(drawCouchCard({ id: 'x' }, 'profil-1', '2026-12-20')).toBeNull()
  })
})

describe('shadowing', () => {
  it('enchaîne lent, normal, puis seul au micro', () => {
    expect(nextShadowingPass('slow')).toBe('normal')
    expect(nextShadowingPass('normal')).toBe('solo')
    expect(nextShadowingPass('solo')).toBeNull()
  })

  it('seul le passage au micro attend un geste', () => {
    expect([isAutomaticPass('slow'), isAutomaticPass('normal'), isAutomaticPass('solo')]).toEqual([
      true,
      true,
      false,
    ])
  })
})
