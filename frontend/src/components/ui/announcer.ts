// Annonces aux lecteurs d'écran : `announce('Juste.')` depuis n'importe où ; `<LiveAnnouncer />`
// (dans App.vue) porte la seule zone annoncée des résultats. Elle existe dès l'ouverture de l'app et
// survit aux écrans : un lecteur d'écran ne lit ni une zone créée avec son texte, ni celle d'un
// micro démonté aussitôt après la réponse.

import { shallowRef } from 'vue'

/** Morceau d'annonce : du français, ou de l'anglais à lire avec une voix anglaise. */
export type AnnouncementPart = string | { en: string }
export type Announcement = AnnouncementPart | readonly AnnouncementPart[]

/** Pause avant d'écrire le texte : le temps de vider la zone, et de regrouper les appels. */
export const ANNOUNCE_DELAY_MS = 100
/** Au-delà, la zone se vide : qui balaie l'écran n'y retrouve pas un vieux résultat. */
export const ANNOUNCE_CLEAR_MS = 10_000

export const announcement = shallowRef<readonly AnnouncementPart[]>([])

let timer: ReturnType<typeof setTimeout> | undefined

/**
 * Annonce un texte. Deux appels rapprochés n'en font qu'un, le dernier : le micro annonce son
 * résultat, et l'activité qui en sait plus (la bonne réponse, un record) le remplace dans son
 * gestionnaire. La zone est vidée avant : deux « Parfait ! » de suite sont lus tous les deux.
 */
export function announce(text: Announcement): void {
  clearTimeout(timer)
  announcement.value = []
  const parts = typeof text === 'string' || 'en' in text ? [text] : text
  timer = setTimeout(() => {
    announcement.value = parts
    timer = setTimeout(() => {
      announcement.value = []
    }, ANNOUNCE_CLEAR_MS)
  }, ANNOUNCE_DELAY_MS)
}
