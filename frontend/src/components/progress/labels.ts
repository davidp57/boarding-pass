// Textes affichés pour l'état du jeu : noms des tampons, dates courtes, codes de destination.
// Aucune règle de jeu ici : tout vient de `computeState`, ce fichier ne fait que le dire.

import { destination } from '@/components/themes/departures'
import type { BadgeId } from '@/core/state'

export interface BadgeLabel {
  /** Texte du tampon, court (il s'imprime en capitales). */
  stamp: string
  /** Ce qu'il faut faire pour l'obtenir. */
  how: string
}

export const BADGE_LABELS: Record<BadgeId, BadgeLabel> = {
  'first-word': { stamp: '1er mot', how: 'Dis ton premier mot' },
  'words-10': { stamp: '10 mots', how: 'Dis 10 mots différents' },
  'words-50': { stamp: '50 mots', how: 'Dis 50 mots différents' },
  'theme-complete': { stamp: 'Thème complet', how: 'Dis tous les mots d’un thème' },
  'quiz-perfect': { stamp: 'Sans faute', how: 'Termine un quiz sans erreur' },
  'check-in': { stamp: 'Check\u2011in', how: 'Réussis le check-in à Séoul' },
  'streak-3': { stamp: '3 jours', how: 'Tiens une série de 3 jours' },
  'streak-7': { stamp: '7 jours', how: 'Tiens une série de 7 jours' },
  'streak-30': { stamp: '30 jours', how: 'Tiens une série de 30 jours' },
  'xp-500': { stamp: '500 XP', how: 'Gagne 500 XP' },
  'xp-1000': { stamp: '1000 XP', how: 'Gagne 1000 XP' },
}

/** Jour `AAAA-MM-JJ` en date de calendrier, sans décalage de fuseau. */
export function dayToDate(day: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y!, m! - 1, d!))
}

/** Jour `AAAA-MM-JJ` décalé de `delta` jours. */
export function addDays(day: string, delta: number): string {
  const date = dayToDate(day)
  date.setUTCDate(date.getUTCDate() + delta)
  return date.toISOString().slice(0, 10)
}

/** « 14 déc. » ; avec `year`, « 14 déc. 2026 ». */
export function shortDate(day: string, year = false): string {
  return dayToDate(day).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    ...(year ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  })
}

/** Code de destination en trois lettres (« Voyage : aéroport et hôtel » → « VOY »). */
export function destinationCode(title: string): string {
  const letters = destination(title)
    .normalize('NFD')
    .replace(/[^A-Za-z]/g, '')
    .toUpperCase()
  return (letters + 'XXX').slice(0, 3)
}

/** « 1 mot », « 3 mots ». */
export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count > 1 ? many : one}`
}
