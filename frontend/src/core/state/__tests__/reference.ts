// Profil du journal de référence (`fixtures/reference-journal.json`).
import type { ProfileLike } from '../catalog'

export const REFERENCE_DAY = '2026-12-20'

export const referenceProfile: ProfileLike = {
  id: 'profil-reference',
  timezone: 'Europe/Paris',
  genre: 'f',
  level: 'beginner',
  themeLevels: { kdramas: 'intermediate' },
  activeThemes: ['travel-airport-hotel', 'fighter-pilot', 'kdramas'],
  rewards: [
    { id: 'glace', label: 'Une glace', xp: 30 },
    { id: 'resto', label: 'Soirée resto', xp: 100000 },
  ],
}
