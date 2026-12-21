// Maîtrise d'un niveau d'un thème, et proposition de monter (BIZ-024 ; voir docs/architecture.md,
// « Niveaux »). La proposition ne s'impose jamais : l'apprenant passe le thème au niveau suivant,
// monte son profil, ou refuse ; un refus ne revient qu'au niveau suivant. Pur : ni Vue ni navigateur.

import type { GameEvent } from './events'
import {
  levelsOf,
  nextLevel,
  playLevel,
  type LevelChoice,
  type LevelId,
  type Leveled,
} from './levels'
import type { WordProgress } from './state'

/** Part des mots du niveau qui doivent avoir atteint `MASTERY_MIN_BOX`. */
export const MASTERY_WORD_SHARE = 0.8
/** Boîte Leitner à atteindre : 3, soit un mot réussi à trois révisions espacées (1 puis 3 jours). */
export const MASTERY_MIN_BOX = 3

/** Ce que la règle lit d'un niveau. */
export interface MasteryLevel {
  words: readonly { id: string }[]
  dialogues: readonly { id: string; kind?: 'scene' | 'quest' }[]
}

export interface Mastery {
  /** Mots du niveau en boîte `MASTERY_MIN_BOX` ou plus (acquis compris). */
  wordsMastered: number
  wordsTotal: number
  /** Scènes du niveau réussies, en trous ou jouées (les quêtes, activité bonus, n'en sont pas). */
  scenesDone: number
  scenesTotal: number
  mastered: boolean
}

/** Dialogues réussis, en trous (`dialogue_completed`) ou joués (`scene_played`) : `themeId/dialogueId`. */
export function dialoguesDone(events: readonly GameEvent[]): Set<string> {
  const done = new Set<string>()
  for (const event of events) {
    if (event.type !== 'dialogue_completed' && event.type !== 'scene_played') continue
    const { themeId, dialogueId } = event.payload
    if (typeof themeId === 'string' && typeof dialogueId === 'string')
      done.add(`${themeId}/${dialogueId}`)
  }
  return done
}

function boxReached(progress: WordProgress | undefined): boolean {
  if (!progress) return false
  return progress.box === 'acquired' || progress.box >= MASTERY_MIN_BOX
}

/**
 * Un niveau est maîtrisé quand 80 % de ses mots sont en boîte 3 ou plus et que toutes ses scènes
 * sont réussies au moins une fois. Un niveau sans scène se juge sur ses mots seuls.
 */
export function levelMastery(
  themeId: string,
  level: MasteryLevel,
  words: Readonly<Record<string, WordProgress>>,
  done: ReadonlySet<string>,
): Mastery {
  const wordsTotal = level.words.length
  const wordsMastered = level.words.filter((w) => boxReached(words[`${themeId}/${w.id}`])).length
  const scenes = level.dialogues.filter((d) => (d.kind ?? 'scene') === 'scene')
  const scenesDone = scenes.filter((d) => done.has(`${themeId}/${d.id}`)).length
  const mastered =
    wordsTotal > 0 &&
    wordsMastered >= Math.ceil(wordsTotal * MASTERY_WORD_SHARE) &&
    scenesDone === scenes.length
  return { wordsMastered, wordsTotal, scenesDone, scenesTotal: scenes.length, mastered }
}

/** Clé d'un refus : le thème et le niveau maîtrisé. Au niveau suivant, la clé change. */
export function levelUpKey(themeId: string, from: LevelId): string {
  return `${themeId}:${from}`
}

export interface LevelUpOffer {
  themeId: string
  /** Niveau maîtrisé, joué jusqu'ici. */
  from: LevelId
  /** Niveau proposé, écrit dans le thème. */
  to: LevelId
  /**
   * Le profil est au niveau maîtrisé : on propose aussi de le monter. Un thème monté seul
   * au-dessus du profil ne propose que de monter ce thème.
   */
  profileToo: boolean
}

/**
 * Proposition de monter pour un thème : son niveau joué est maîtrisé, le niveau suivant est écrit
 * dans le thème, et l'apprenant n'a pas déjà refusé à ce niveau. `null` sinon.
 */
export function levelUpOffer(
  theme: Leveled<MasteryLevel>,
  choice: LevelChoice & { dismissedLevelUps?: readonly string[] },
  words: Readonly<Record<string, WordProgress>>,
  done: ReadonlySet<string>,
): LevelUpOffer | null {
  const from = playLevel(theme, choice)
  if (!from) return null
  const to = nextLevel(from)
  if (!to || !levelsOf(theme).includes(to)) return null
  if (choice.dismissedLevelUps?.includes(levelUpKey(theme.id, from))) return null
  if (!levelMastery(theme.id, theme.levels[from]!, words, done).mastered) return null
  return { themeId: theme.id, from, to, profileToo: (choice.level ?? 'beginner') === from }
}
