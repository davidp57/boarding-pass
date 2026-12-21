// Thèmes du catalogue présentés en lignes du tableau des départs (`DepartureBoard`).
// Le numéro de vol se déduit de l'identifiant du thème : il ne change pas quand on en ajoute un.

import type { DepartureRow } from '@/components/ui/types'
import { LEVEL_CODES, LEVEL_LABELS, LEVELS, type ThemeFile } from '@/core/levels'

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

/**
 * Lignes du tableau des départs. Un thème qui porte ses niveaux (`levels`) les montre :
 * A1, A2, B1, ceux pas encore écrits en pointillés.
 */
export function themeDepartures(
  themes: readonly (Pick<ThemeFile, 'id' | 'title'> & Partial<Pick<ThemeFile, 'levels'>>)[],
  active: readonly string[],
): DepartureRow[] {
  return themes.map((theme) => ({
    id: theme.id,
    code: flightNumber(theme.id),
    city: destination(theme.title),
    sub: theme.title,
    on: active.includes(theme.id),
    ...(theme.levels
      ? {
          levels: LEVELS.map((level) => ({
            code: LEVEL_CODES[level],
            label: LEVEL_LABELS[level],
            off: theme.levels![level] === undefined,
          })),
        }
      : {}),
  }))
}
