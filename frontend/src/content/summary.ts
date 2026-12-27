// Sommaire d'un thème : ce que l'app sait de lui avant de l'ouvrir. Il est dans le fichier d'entrée,
// pour les 13 thèmes ; le contenu, lui, se charge à la demande (`themes.ts`).
// On y trouve de quoi montrer le tableau des départs et calculer l'état du jeu, la maîtrise et les
// missions : les identifiants, jamais les textes à apprendre.
// La construction s'en sert (`vite/content.ts`), donc rien ici ne dépend de Vite : l'alias `@` ne
// vaut que pour les types.
import type { Mission, Theme as ThemeFile } from '@/types/generated/theme'

import { levelsOf, type Leveled } from '../core/levels'

export interface LevelSummary {
  words: { id: string }[]
  dialogues: { id: string; kind?: 'scene' | 'quest' }[]
  missions: Mission[]
  /** Nombre de questions du défi à deux. */
  questions: number
}

export interface ThemeSummary extends Leveled<LevelSummary> {
  title: string
  tagline?: string
  emoji: string
  /** Le thème dit l'indicatif de l'apprenant (`{callsign}`). */
  callsign: boolean
}

export function summarize(file: ThemeFile): ThemeSummary {
  const levels: ThemeSummary['levels'] = {}
  for (const id of levelsOf(file)) {
    const level = file.levels[id]!
    levels[id] = {
      words: level.words.map((word) => ({ id: word.id })),
      dialogues: level.dialogues.map(({ id, kind }) => (kind ? { id, kind } : { id })),
      missions: level.missions,
      questions: level.challenge.length,
    }
  }
  return {
    id: file.id,
    title: file.title,
    ...(file.tagline ? { tagline: file.tagline } : {}),
    emoji: file.emoji,
    callsign: JSON.stringify(file).includes('{callsign}'),
    levels,
  }
}
