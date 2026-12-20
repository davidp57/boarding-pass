// Mission canapé (BIZ-013) : avant une activité à deux, une carte de 5 phrases du thème à placer
// pendant l'activité. La carte se tire de façon déterministe : même profil, même jour, même thème,
// même carte, sur tous les appareils.

import type { Theme } from '@/types/generated/theme'

import { drawSeeded } from './shuffle'

export const COUCH_CARD_SIZE = 5

/** Carte du jour pour un thème : identifiants de mots ; `null` si le thème n'a pas de mission canapé. */
export function drawCouchCard(
  theme: Pick<Theme, 'id' | 'couchMission'>,
  profileId: string,
  day: string,
): string[] | null {
  if (!theme.couchMission) return null
  return drawSeeded(
    theme.couchMission.phrases,
    COUCH_CARD_SIZE,
    `${profileId}:${day}:${theme.id}:couch`,
  )
}
