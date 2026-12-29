// Séance de 10 minutes : composée à partir de l'état du jeu, du catalogue et du profil.
// Dans l'ordre : révisions dues (8 au plus), 3 à 5 mots nouveaux d'un thème actif, un quiz
// d'écoute, un dialogue à trous ou une scène, puis une production orale finale (le quiz inverse :
// l'apprenant voit le français et dit l'anglais). Chaque étape a une durée estimée ; le total ne
// dépasse pas 10 minutes. Pur : ni Vue ni navigateur.

import type { Dialogue, Line, Word } from '@/types/generated/theme'

import { givesAway } from './answers'
import { drawSeeded } from './bonus/shuffle'
import { playLevel, type LevelId, type Leveled } from './levels'
import type { GameEvent, PayloadByType } from './events'
import { hasGaps } from './scene'
import { isSaid, type GameState, type ProfileLike } from './state'

/** Révisions dues prises dans une séance, au plus. */
export const MAX_REVIEWS = 8
/** Mots nouveaux d'une séance : 3 au moins (si le thème en a), 5 au plus. */
export const MIN_NEW_WORDS = 3
export const MAX_NEW_WORDS = 5
/** Questions du quiz d'écoute. */
export const MIN_QUIZ = 4
export const MAX_QUIZ = 5
/** Mots à dire dans la production orale finale. */
export const FINAL_WORDS = 3
/** Durée d'une séance, au plus, en secondes. */
export const SESSION_SECONDS = 600

/** Durées estimées, en secondes (écouter, dire, passer au suivant). */
export const DURATION = {
  reviewWord: 20,
  newWord: 45,
  quizQuestion: 15,
  /** Le mot à dire qui clôt le quiz d'écoute. */
  quizFinal: 20,
  finalWord: 20,
  dialogue: 150,
} as const

/** Ce que la séance lit d'un niveau d'un thème. */
export interface SessionLevel {
  words: readonly Pick<Word, 'id' | 'en' | 'fr'>[]
  dialogues: readonly (Pick<Dialogue, 'id' | 'kind'> & { lines: readonly Pick<Line, 'en'>[] })[]
}

/** Ce que la séance lit d'un thème : ses niveaux. Un fichier de thème convient. */
export type SessionTheme = Leveled<SessionLevel>

/** Un thème au niveau joué : ce dont la séance tire ses nouveautés. */
type PlayedTheme = SessionLevel & { id: string; level: LevelId }

export type SessionStep =
  | { kind: 'review'; themeId: string; wordIds: string[]; seconds: number }
  | { kind: 'words'; themeId: string; wordIds: string[]; seconds: number }
  | { kind: 'quiz'; themeId: string; wordIds: string[]; seconds: number }
  | { kind: 'gaps' | 'scene'; themeId: string; dialogueId: string; seconds: number }
  | { kind: 'final'; themeId: string; wordIds: string[]; seconds: number }

export type SessionStepKind = SessionStep['kind']

export interface SessionPlan {
  /** Thème des nouveautés, du quiz, du dialogue et de la fin ; `null` sans thème actif. */
  themeId: string | null
  /** Niveau joué de ce thème : les étapes autres que les révisions y prennent leur contenu. */
  level: LevelId | null
  /** Le thème n'a plus de mot jamais dit : la séance fait réviser ses mots les plus anciens. */
  exhausted: boolean
  steps: SessionStep[]
  /** Durée estimée de la séance, en secondes. */
  seconds: number
}

export interface SessionOptions {
  /** Graine des tirages (thème, dialogue, trous ou scène) ; par défaut profil + jour. */
  seed?: string
}

/**
 * Compose la séance du jour. Sans thème actif, elle est vide (`themeId` à `null`).
 * Sans révision due, elle commence par les mots nouveaux ; quand le thème n'a plus de mot neuf,
 * elle reprend ses mots vus il y a le plus longtemps.
 */
export function buildSession(
  state: Pick<GameState, 'dueReviews' | 'words'>,
  catalog: readonly SessionTheme[],
  profile: Pick<ProfileLike, 'id' | 'activeThemes' | 'level' | 'themeLevels'>,
  today: string,
  options: SessionOptions = {},
): SessionPlan {
  const seed = options.seed ?? `${profile.id}/${today}`
  const byId = new Map(catalog.map((theme) => [theme.id, theme]))
  // Chaque thème actif au niveau joué (celui du profil, ou le plus proche écrit)
  const active = profile.activeThemes.flatMap((id): PlayedTheme[] => {
    const file = byId.get(id)
    const level = file ? playLevel(file, profile) : undefined
    const content = level ? file!.levels[level] : undefined
    return content && level ? [{ id, level, ...content }] : []
  })
  if (active.length === 0)
    return { themeId: null, level: null, exhausted: false, steps: [], seconds: 0 }

  const seen = (theme: PlayedTheme, wordId: string) => isSaid(state.words[`${theme.id}/${wordId}`])
  const unseen = (theme: PlayedTheme) => theme.words.filter((w) => !seen(theme, w.id))

  // Thème des nouveautés : un thème actif qui a encore des mots neufs, tiré au sort
  const fresh = active.filter((theme) => unseen(theme).length > 0)
  const theme = drawSeeded(fresh.length > 0 ? fresh : active, 1, `${seed}/theme`)[0]!
  const exhausted = fresh.length === 0

  let reviews = state.dueReviews.slice(0, MAX_REVIEWS)
  const reviewed = (wordId: string) =>
    reviews.some((r) => r.themeId === theme.id && r.wordId === wordId)
  // Un mot jamais dit peut être à revoir (réponse donnée au quiz) : il ne vient pas deux fois
  let newWords = unseen(theme)
    .map((w) => w.id)
    .filter((id) => !reviewed(id))
    .slice(0, MAX_NEW_WORDS)

  // Mots déjà vus du thème, du plus ancien au plus récent : de quoi compléter le quiz
  const practice = theme.words
    .map((w) => w.id)
    .filter((id) => seen(theme, id))
    .sort((a, b) => {
      const la = state.words[`${theme.id}/${a}`]!.lastSeen
      const lb = state.words[`${theme.id}/${b}`]!.lastSeen
      return la < lb ? -1 : la > lb ? 1 : 0
    })

  // Un mot que sa traduction donne (« bus ») ne fait pas une question : il passe en dernier recours
  const obvious = new Set(theme.words.filter(givesAway).map((w) => w.id))

  const dialogue = pickDialogue(theme, seed)

  const compose = (): SessionStep[] => {
    const steps: SessionStep[] = []
    // Révisions : une étape par thème, dans l'ordre des plus en retard
    const reviewThemes = [...new Set(reviews.map((r) => r.themeId))]
    for (const themeId of reviewThemes) {
      const wordIds = reviews.filter((r) => r.themeId === themeId).map((r) => r.wordId)
      steps.push({
        kind: 'review',
        themeId,
        wordIds,
        seconds: wordIds.length * DURATION.reviewWord,
      })
    }
    if (newWords.length > 0)
      steps.push({
        kind: 'words',
        themeId: theme.id,
        wordIds: newWords,
        seconds: newWords.length * DURATION.newWord,
      })

    // Mots nouveaux d'abord, puis les plus anciens vus, puis d'autres mots neufs du thème
    const pool = [
      ...new Set([
        ...newWords,
        ...practice.filter((id) => !reviewed(id)),
        ...practice,
        ...unseen(theme).map((w) => w.id),
      ]),
    ]
    const quizWords = pool.slice(0, Math.max(MIN_QUIZ, Math.min(MAX_QUIZ, newWords.length)))
    if (quizWords.length > 0)
      steps.push({
        kind: 'quiz',
        themeId: theme.id,
        wordIds: quizWords,
        seconds: quizWords.length * DURATION.quizQuestion + DURATION.quizFinal,
      })

    if (dialogue)
      steps.push({
        kind: dialogue.kind,
        themeId: theme.id,
        dialogueId: dialogue.id,
        seconds: DURATION.dialogue,
      })

    const lately = newWords.length > 0 ? newWords : quizWords
    const asked = (ids: readonly string[]) => ids.filter((id) => !obvious.has(id))
    const drawn = drawSeeded(asked(lately), FINAL_WORDS, `${seed}/final`)
    // Trop peu : des mots déjà vus complètent, jamais des mots pas encore appris
    const finalWords = [...new Set([...drawn, ...asked(practice), ...lately])].slice(0, FINAL_WORDS)
    if (finalWords.length > 0)
      steps.push({
        kind: 'final',
        themeId: theme.id,
        wordIds: finalWords,
        seconds: finalWords.length * DURATION.finalWord,
      })
    return steps
  }

  // Dix minutes au plus : on retire des mots nouveaux (jusqu'à 3), puis des révisions
  let steps = compose()
  while (total(steps) > SESSION_SECONDS) {
    if (newWords.length > MIN_NEW_WORDS) newWords = newWords.slice(0, -1)
    else if (reviews.length > 0) reviews = reviews.slice(0, -1)
    else break
    steps = compose()
  }
  return { themeId: theme.id, level: theme.level, exhausted, steps, seconds: total(steps) }
}

function total(steps: readonly SessionStep[]): number {
  return steps.reduce((sum, step) => sum + step.seconds, 0)
}

/** Dialogue de la séance : une scène du thème (pas une quête), en trous ou jouée. */
function pickDialogue(
  theme: PlayedTheme,
  seed: string,
): { id: string; kind: 'gaps' | 'scene' } | null {
  const scenes = theme.dialogues.filter((d) => (d.kind ?? 'scene') === 'scene')
  const dialogue = drawSeeded(scenes, 1, `${seed}/dialogue`)[0]
  if (!dialogue) return null
  const modes = hasGaps(dialogue) ? (['gaps', 'scene'] as const) : (['scene'] as const)
  return { id: dialogue.id, kind: drawSeeded(modes, 1, `${seed}/mode`)[0]! }
}

/** Mission avancée pendant la séance. */
export interface AdvancedMission {
  id: string
  label: string
  progress: number
  target: number
  done: boolean
  /** La mission vient d'être remplie. */
  justDone: boolean
}

/** Bilan d'une séance : l'écart entre l'état d'avant et l'état d'après. */
export interface SessionReport {
  xpGained: number
  levelBefore: GameState['level']
  level: GameState['level']
  levelUp: boolean
  /** Tampons obtenus pendant la séance. */
  newBadges: GameState['badges']
  streak: GameState['streak']
  /** Missions qui ont avancé, dans l'ordre du jour. */
  missions: AdvancedMission[]
  missionsDone: number
  missionsTotal: number
}

/** Compare l'état d'avant la séance à celui d'après : XP, niveau, tampons, missions. */
export function sessionReport(
  before: Pick<GameState, 'xp' | 'level' | 'badges' | 'missions'>,
  after: Pick<GameState, 'xp' | 'level' | 'badges' | 'missions' | 'streak'>,
): SessionReport {
  const had = new Set(before.badges.map((b) => b.id))
  const previous = new Map(before.missions.map((m) => [m.id, m]))
  const missions = after.missions.flatMap((mission) => {
    const old = previous.get(mission.id)
    if (old && old.progress >= mission.progress) return []
    return [
      {
        id: mission.id,
        label: mission.label,
        progress: mission.progress,
        target: mission.target,
        done: mission.done,
        justDone: mission.done && !(old?.done ?? false),
      },
    ]
  })
  return {
    xpGained: Math.max(0, after.xp.total - before.xp.total),
    levelBefore: before.level,
    level: after.level,
    levelUp: after.level.number > before.level.number,
    newBadges: after.badges.filter((b) => !had.has(b.id)),
    streak: after.streak,
    missions,
    missionsDone: after.missions.filter((m) => m.done).length,
    missionsTotal: after.missions.length,
  }
}

/** Mots différents dits juste dans ces événements : activité Mots ou révision réussie. */
export function wordsSaid(events: readonly GameEvent[]): number {
  const keys = new Set<string>()
  for (const event of events) {
    if (event.type !== 'word_said' && event.type !== 'word_reviewed') continue
    const payload = event.payload as PayloadByType['word_said']
    if (payload.ok) keys.add(`${payload.themeId}/${payload.wordId}`)
  }
  return keys.size
}

/**
 * XP de chaque étape de la séance. `marks[i]` est le début de l'étape `i` ; une étape finie
 * pousse le début de la suivante (ou la fin de la séance), d'où `marks.length === done + 1`.
 * `current` est l'XP déjà gagnée dans l'étape en cours, quand la séance s'arrête avant sa fin.
 * `xpAt(instant)` donne l'XP totale des événements antérieurs à l'instant.
 */
export function stepXp(
  xpAt: (instant: number) => number,
  marks: readonly number[],
  done: number,
  end: number,
): { steps: number[]; current: number } {
  const at = (n: number) => xpAt(marks[n] ?? end)
  const steps = Array.from({ length: done }, (_, n) => Math.max(0, at(n + 1) - at(n)))
  return { steps, current: Math.max(0, xpAt(end) - at(done)) }
}

// ── Séance gardée ────────────────────────────────────────────────────────────
// Une séance mise en pause, ou coupée (appel, rechargement), se reprend le jour même à l'étape
// atteinte. On garde la position dans le programme, jamais les événements : ils sont au journal.

/** Moments joués de la séance, `[début, fin)` en ms : ce qui se passe pendant une pause n'en est pas. */
export interface SessionSpan {
  from: number
  to: number
}

export interface SavedSession {
  version: 1
  /** Jour du départ (`AAAA-MM-JJ`, fuseau du profil) : le lendemain, la séance est oubliée. */
  day: string
  plan: SessionPlan
  /** Indicatif du départ. */
  callsign: string | null
  /** Séance faite sans micro. */
  silent: boolean
  /** Bilan de chaque étape finie ; sa longueur est la position dans le programme. */
  done: string[]
  /** Début de chaque étape commencée (voir `stepXp`). */
  marks: number[]
  spans: SessionSpan[]
}

const STEP_KINDS: readonly string[] = ['review', 'words', 'quiz', 'gaps', 'scene', 'final']

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null
const isNumber = (value: unknown): value is number => Number.isFinite(value)
const isString = (value: unknown): value is string => typeof value === 'string'
const isList = <T>(value: unknown, of: (item: unknown) => item is T): value is T[] =>
  Array.isArray(value) && value.every(of)

function isStep(value: unknown): value is SessionStep {
  if (!isRecord(value) || !isString(value.kind) || !STEP_KINDS.includes(value.kind)) return false
  if (!isString(value.themeId) || !isNumber(value.seconds)) return false
  return value.kind === 'gaps' || value.kind === 'scene'
    ? isString(value.dialogueId)
    : isList(value.wordIds, isString)
}

const isSpan = (value: unknown): value is SessionSpan =>
  isRecord(value) && isNumber(value.from) && isNumber(value.to)

/** Relit une séance gardée ; `null` si la forme n'est pas la nôtre (autre version, texte abîmé). */
export function parseSavedSession(value: unknown): SavedSession | null {
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.plan)) return null
  const { plan } = value
  const valid =
    isString(value.day) &&
    (value.callsign === null || isString(value.callsign)) &&
    typeof value.silent === 'boolean' &&
    isList(value.done, isString) &&
    isList(value.marks, isNumber) &&
    value.marks.length === value.done.length + 1 &&
    isList(value.spans, isSpan) &&
    value.spans.length > 0 &&
    (plan.themeId === null || isString(plan.themeId)) &&
    (plan.level === null || isString(plan.level)) &&
    typeof plan.exhausted === 'boolean' &&
    isNumber(plan.seconds) &&
    isList(plan.steps, isStep) &&
    value.done.length < plan.steps.length
  return valid ? (value as unknown as SavedSession) : null
}

/**
 * La séance gardée telle qu'elle peut reprendre `today`, ou `null` s'il faut l'oublier : la journée
 * a changé, ou plus rien de ce qui reste n'est jouable.
 * Les étapes finies ne bougent pas. Parmi celles qui restent, tombent les thèmes retirés (du
 * catalogue ou des thèmes à bord), les mots et les dialogues disparus. Un niveau changé dans le
 * profil ne change rien : la séance finit au niveau du départ, tant qu'il est écrit.
 */
export function resumeSession(
  saved: SavedSession,
  catalog: readonly SessionTheme[],
  profile: Pick<ProfileLike, 'activeThemes'>,
  today: string,
): SavedSession | null {
  if (saved.day !== today) return null
  const level = saved.plan.level
  const playable = (step: SessionStep): SessionStep[] => {
    const theme = catalog.find((t) => t.id === step.themeId)
    if (!theme || !profile.activeThemes.includes(theme.id)) return []
    // Les révisions portent sur tous les niveaux ; le reste vient du niveau de la séance
    if (step.kind !== 'review' && (!level || !theme.levels[level])) return []
    const blocks = (
      step.kind === 'review' ? Object.values(theme.levels) : [theme.levels[level!]]
    ).filter((block) => block !== undefined)
    if ('wordIds' in step) {
      const wordIds = step.wordIds.filter((id) =>
        blocks.some((block) => block.words.some((word) => word.id === id)),
      )
      return wordIds.length > 0 ? [{ ...step, wordIds }] : []
    }
    const dialogue = blocks
      .flatMap((block) => block.dialogues)
      .find((d) => d.id === step.dialogueId)
    if (!dialogue) return []
    // Un dialogue réécrit sans trou se joue
    return [step.kind === 'gaps' && !hasGaps(dialogue) ? { ...step, kind: 'scene' } : step]
  }
  const position = saved.done.length
  const steps = [
    ...saved.plan.steps.slice(0, position),
    ...saved.plan.steps.slice(position).flatMap(playable),
  ]
  if (steps.length === position) return null
  return { ...saved, plan: { ...saved.plan, steps, seconds: total(steps) } }
}

/** Événements enregistrés pendant les moments joués. */
export function eventsDuring(
  events: readonly GameEvent[],
  spans: readonly SessionSpan[],
): GameEvent[] {
  return events.filter((event) => {
    const at = Date.parse(event.ts)
    return spans.some((span) => at >= span.from && at < span.to)
  })
}

/**
 * XP gagnée dans la séance avant l'instant `at`, pauses exclues. `xpAt(instant)` donne l'XP totale
 * des événements antérieurs à l'instant.
 */
export function xpDuring(
  xpAt: (instant: number) => number,
  spans: readonly SessionSpan[],
  at: number,
): number {
  return spans
    .filter((span) => span.from < at)
    .reduce((sum, span) => sum + xpAt(Math.min(span.to, at)) - xpAt(span.from), 0)
}

/**
 * Bilan d'une séance jouée en plusieurs fois : ce que chaque moment a apporté, additionné. L'XP, les
 * tampons et les missions gagnés pendant une pause n'y sont pas ; le niveau et la série sont ceux
 * de la fin.
 */
export function sessionReportOver(
  moments: readonly {
    before: Parameters<typeof sessionReport>[0]
    after: Parameters<typeof sessionReport>[1]
  }[],
): SessionReport {
  const reports = moments.map(({ before, after }) => sessionReport(before, after))
  const last = reports[reports.length - 1]!
  const { missions } = moments[moments.length - 1]!.after
  return {
    ...last,
    xpGained: reports.reduce((sum, report) => sum + report.xpGained, 0),
    levelBefore: reports[0]!.levelBefore,
    levelUp: reports.some((report) => report.levelUp),
    newBadges: reports.flatMap((report) => report.newBadges),
    missions: missions.flatMap((mission) => {
      const advanced = reports.flatMap((r) => r.missions.filter((m) => m.id === mission.id))
      if (advanced.length === 0) return []
      const { id, label, progress, target, done } = mission
      return [{ id, label, progress, target, done, justDone: advanced.some((m) => m.justDone) }]
    }),
  }
}
