// Thèmes du catalogue présentés en lignes du tableau des départs (`DepartureBoard`).
// Le numéro de vol se déduit de l'identifiant du thème : il ne change pas quand on en ajoute un.

import type { DepartureRow } from '@/components/ui/types'
import type { Theme } from '@/content/themes'

/** Numéro de vol stable entre 100 et 999, tiré de l'identifiant. */
export function flightNumber(id: string): string {
  let hash = 0
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return String(100 + (hash % 900))
}

/** Destination affichée : le titre avant les deux-points (« Voyage : aéroport et hôtel » → « Voyage »). */
export function destination(title: string): string {
  return title.split(':')[0]!.trim()
}

export function themeDepartures(
  themes: readonly Pick<Theme, 'id' | 'title'>[],
  active: readonly string[],
): DepartureRow[] {
  return themes.map((theme) => ({
    id: theme.id,
    code: flightNumber(theme.id),
    city: destination(theme.title),
    sub: theme.title,
    on: active.includes(theme.id),
  }))
}
