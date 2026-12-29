// Où en est l'apprenant dans un thème, au niveau affiché, et l'activité à lui conseiller (voir
// docs/architecture.md, « Continuer un thème »). Tout se lit dans le journal et dans l'état du
// jeu ; la page du thème affiche ce que ces fonctions rendent. Pur : ni Vue ni navigateur.

import type { GameEvent } from './events'
import type { Theme } from './levels'
import { hasGaps } from './scene'
import { MAX_QUIZ, MAX_REVIEWS } from './session'
import { isSaid, type WordProgress } from './state'

/** Une activité : jamais faite, commencée, ou faite. */
export type ProgressStatus = 'new' | 'started' | 'done'

export interface ActivityProgress {
  status: ProgressStatus
  /** Chiffre à montrer quand il existe : mots dits, fins découvertes, meilleur score. */
  count?: { done: number; total: number }
}

export interface DialogueProgress extends ActivityProgress {
  gapsDone: boolean
  sceneDone: boolean
}

export interface ThemeProgress {
  words: ActivityProgress
  quiz: ActivityProgress
  quizReverse: ActivityProgress
  speed: ActivityProgress
  shadowing: ActivityProgress
  couch: ActivityProgress
  /** Par identifiant : scènes, quêtes, chats et chaînes du niveau. */
  dialogues: Record<string, DialogueProgress>
  quests: Record<string, ActivityProgress>
  chats: Record<string, ActivityProgress>
  chains: Record<string, ActivityProgress>
}

/** Ce que ces fonctions lisent d'un thème au niveau joué. Un `Theme` convient. */
export type ProgressTheme = Pick<Theme, 'id'> & {
  words: readonly { id: string }[]
  dialogues: readonly {
    id: string
    kind?: 'scene' | 'quest'
    lines: readonly { en: string; ending?: string }[]
  }[]
  chats?: readonly { id: string }[]
  chains?: readonly { id: string }[]
}

type WordStates = Readonly<Record<string, Pick<WordProgress, 'due' | 'unsaid'>>>

const once = (done: boolean): ActivityProgress => ({ status: done ? 'done' : 'new' })

/** « 12 sur 26 » : commencé dès le premier, fait au dernier. */
function counted(done: number, total: number): ActivityProgress {
  const status = done === 0 ? 'new' : done < total ? 'started' : 'done'
  return { status, count: { done, total } }
}

/**
 * Avancement de chaque activité du thème. `events` est tout le journal, dans n'importe quel ordre.
 * `quiz_completed` ne dit pas son niveau : c'est celui des questions répondues juste avant.
 * Une séance finit par un quiz inversé de 3 mots, sous le même nom : trop court, il ne fait pas
 * passer le quiz du thème pour fait.
 */
export function themeProgress(
  theme: ProgressTheme,
  words: WordStates,
  events: readonly GameEvent[],
): ThemeProgress {
  const wordIds = new Set(theme.words.map((w) => w.id))
  const mine = events
    .filter((event) => 'themeId' in event.payload && event.payload.themeId === theme.id)
    .sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts))

  const gaps = new Set<string>()
  const scenes = new Set<string>()
  const chats = new Set<string>()
  const chains = new Set<string>()
  const endings = new Map<string, Set<string>>()
  const quizzes = new Map<string, ActivityProgress>()
  /** Le quiz en cours porte-t-il sur ce niveau ? D'après sa dernière question. */
  const atLevel = new Map<string, boolean>()
  let speed = false
  let shadowing = false
  let couch = false

  for (const event of mine) {
    switch (event.type) {
      case 'quiz_answered': {
        const { quizId, questionId } = event.payload
        const here = wordIds.has(questionId)
        atLevel.set(quizId, here)
        if (here && !quizzes.has(quizId)) quizzes.set(quizId, { status: 'started' })
        break
      }
      case 'quiz_completed': {
        const { quizId, correct, total } = event.payload
        if (!atLevel.get(quizId) || total < Math.min(MAX_QUIZ, theme.words.length)) break
        const best = quizzes.get(quizId)?.count
        const better = !best || correct / total >= best.done / best.total
        quizzes.set(quizId, {
          status: 'done',
          count: better ? { done: correct, total } : best,
        })
        break
      }
      case 'dialogue_completed':
        gaps.add(event.payload.dialogueId)
        break
      case 'scene_played':
        scenes.add(event.payload.dialogueId)
        break
      case 'quest_completed': {
        const { dialogueId, endingId } = event.payload
        endings.set(dialogueId, (endings.get(dialogueId) ?? new Set()).add(endingId))
        break
      }
      case 'chat_completed':
        chats.add(event.payload.chatId)
        break
      case 'chain_completed':
        chains.add(event.payload.chainId)
        break
      case 'sprint_said':
        speed ||= wordIds.has(event.payload.wordId)
        break
      case 'shadowing_completed':
        shadowing ||= event.payload.ok && wordIds.has(event.payload.wordId)
        break
      case 'couch_completed':
        couch ||= (event.payload.heard ?? []).some((id) => wordIds.has(id))
        break
    }
  }

  const said = theme.words.filter((w) => isSaid(words[`${theme.id}/${w.id}`])).length
  const dialogues: ThemeProgress['dialogues'] = {}
  const quests: ThemeProgress['quests'] = {}
  for (const dialogue of theme.dialogues) {
    if (dialogue.kind === 'quest') {
      const total = dialogue.lines.filter((line) => line.ending).length
      quests[dialogue.id] = counted(endings.get(dialogue.id)?.size ?? 0, total)
      continue
    }
    const gapsDone = gaps.has(dialogue.id)
    const sceneDone = scenes.has(dialogue.id)
    dialogues[dialogue.id] = {
      status: sceneDone ? 'done' : gapsDone ? 'started' : 'new',
      gapsDone,
      sceneDone,
    }
  }
  return {
    words: counted(said, theme.words.length),
    quiz: quizzes.get('listening') ?? { status: 'new' },
    quizReverse: quizzes.get('listening-reverse') ?? { status: 'new' },
    speed: once(speed),
    shadowing: once(shadowing),
    couch: once(couch),
    dialogues,
    quests,
    chats: Object.fromEntries((theme.chats ?? []).map(({ id }) => [id, once(chats.has(id))])),
    chains: Object.fromEntries((theme.chains ?? []).map(({ id }) => [id, once(chains.has(id))])),
  }
}

/** Mots d'une manche de l'activité Mots. */
export const WORDS_PER_ROUND = 5

/** L'activité conseillée ; `done` quand il ne reste rien à ce niveau aujourd'hui. */
export type Advice =
  | { kind: 'words' | 'quiz' | 'quiz-reverse' | 'review' | 'done' }
  | { kind: 'gaps' | 'scene'; dialogueId: string }

/**
 * Par où continuer : les mots jamais dits, les deux quiz, puis chaque dialogue, à trous et ensuite
 * joué, et enfin les révisions dues. Un dialogue déjà joué est fait, même sans ses trous. Les bonus
 * ne se conseillent pas : ils sont là pour le plaisir.
 */
export function nextActivity(
  theme: ProgressTheme,
  progress: ThemeProgress,
  words: WordStates,
  today: string,
): Advice {
  if (progress.words.status !== 'done') return { kind: 'words' }
  if (progress.quiz.status !== 'done') return { kind: 'quiz' }
  if (progress.quizReverse.status !== 'done') return { kind: 'quiz-reverse' }
  for (const dialogue of theme.dialogues) {
    const state = progress.dialogues[dialogue.id]
    if (!state || state.sceneDone) continue
    const kind = hasGaps(dialogue) && !state.gapsDone ? 'gaps' : 'scene'
    return { kind, dialogueId: dialogue.id }
  }
  return dueWords(theme, words, today).length > 0 ? { kind: 'review' } : { kind: 'done' }
}

/** Mots du niveau à revoir aujourd'hui, les plus en retard d'abord, une séance au plus. */
export function dueWords<W extends { id: string }>(
  theme: { id: string; words: readonly W[] },
  words: WordStates,
  today: string,
): W[] {
  return theme.words
    .flatMap((word) => {
      const due = words[`${theme.id}/${word.id}`]?.due
      return due !== undefined && due <= today ? [{ word, due }] : []
    })
    .sort((a, b) => a.due.localeCompare(b.due))
    .slice(0, MAX_REVIEWS)
    .map(({ word }) => word)
}

/**
 * Mots à jouer dans l'activité Mots : les jamais dits d'abord, dans l'ordre du thème, puis ceux dits
 * il y a le plus longtemps. Sans ce choix, l'activité reprendrait toujours les premiers du thème.
 * La date vient du journal : `lastSeen` ne bouge pas quand on redit un mot connu, et elle est au
 * jour près.
 */
export function wordsToSay<W extends { id: string }>(
  theme: { id: string; words: readonly W[] },
  words: WordStates,
  events: readonly GameEvent[],
  count = WORDS_PER_ROUND,
): W[] {
  const last = new Map<string, number>()
  for (const event of events) {
    if (event.type !== 'word_said' && event.type !== 'word_reviewed') continue
    const { themeId, wordId } = event.payload
    if (themeId !== theme.id) continue
    last.set(wordId, Math.max(last.get(wordId) ?? 0, Date.parse(event.ts)))
  }
  const seen = (word: W) =>
    isSaid(words[`${theme.id}/${word.id}`]) ? (last.get(word.id) ?? 0) : Number.NEGATIVE_INFINITY
  // Pas de soustraction : deux mots jamais dits donneraient NaN
  const order = (a: number, b: number) => (a === b ? 0 : a < b ? -1 : 1)
  return [...theme.words].sort((a, b) => order(seen(a), seen(b))).slice(0, count)
}
