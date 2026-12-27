// Thèmes du catalogue présentés en lignes du tableau des départs (`DepartureBoard`).
// Le numéro de vol se déduit de l'identifiant du thème : il ne change pas quand on en ajoute un.

import type { DepartureRow } from '@/components/ui/types'
import type { ThemeSummary } from '@/content/themes'
import { LEVEL_CODES, LEVEL_LABELS, LEVELS } from '@/core/levels'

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

/** Ce que le titre ajoute à la destination (« aéroport et hôtel »), vide s'il n'y ajoute rien. */
function titleDetail(title: string): string {
  return title.split(':').slice(1).join(':').trim()
}

/** Les thèmes à bord d'abord, dans l'ordre du profil ; le reste garde l'ordre du catalogue. */
export function aboardFirst<T extends { id: string }>(
  themes: readonly T[],
  active: readonly string[],
): T[] {
  const aboard = active.flatMap((id) => themes.find((theme) => theme.id === id) ?? [])
  return [...aboard, ...themes.filter((theme) => !active.includes(theme.id))]
}

/**
 * Lignes du tableau des départs. Un thème qui porte ses niveaux (`levels`) les montre :
 * A1, A2, B1, ceux pas encore écrits en pointillés. Sous la destination : l'accroche du thème,
 * sinon la suite de son titre.
 */
export function themeDepartures(
  themes: readonly (Pick<ThemeSummary, 'id' | 'title'> &
    Partial<Pick<ThemeSummary, 'levels' | 'tagline'>>)[],
  active: readonly string[],
): DepartureRow[] {
  return themes.map((theme) => ({
    id: theme.id,
    code: flightNumber(theme.id),
    city: destination(theme.title),
    sub: theme.tagline ?? titleDetail(theme.title),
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
