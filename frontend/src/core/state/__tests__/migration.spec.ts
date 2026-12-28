// Migration des thèmes en v2 (TEC-012) : un journal existant doit donner le même état.
// `fixtures/legacy-journal.json` a été écrit depuis le catalogue v1 (tous les mots, dialogues,
// chaînes, chats, phrases des quatre thèmes) ; `fixtures/legacy-state.json` est l'état que le
// code v1 en tirait. Le catalogue v2 doit rendre exactement le même état.
import { describe, expect, it } from 'vitest'

import type { GameEvent } from '@/core/events'
import { themes } from '@/content/themes'

import type { ProfileLike } from '../catalog'
import { computeState } from '../computeState'
import journal from './fixtures/legacy-journal.json'

const profile: ProfileLike = {
  id: 'profil-migration',
  timezone: 'Europe/Paris',
  genre: 'f',
  activeThemes: ['diablo4-coop', 'kdramas', 'sport-solo', 'travel-airport-hotel'],
  rewards: [{ id: 'glace', label: 'Une glace', xp: 30 }],
}

describe('migration des thèmes en v2', () => {
  it('le journal existant donne le même état qu’avant la migration', async () => {
    const state = computeState(journal as GameEvent[], profile, themes, '2026-12-20')
    await expect(JSON.stringify(state, null, 1) + '\n').toMatchFileSnapshot(
      './fixtures/legacy-state.json',
    )
  })
})
