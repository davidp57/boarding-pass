// Calcul de l'état du jeu depuis le journal (voir docs/architecture.md, « Journal d'événements »).
// Fonction pure et déterministe : même journal, même profil, même catalogue, même jour → même état,
// quel que soit l'ordre d'arrivée des événements.

import { COUCH_CARD_SIZE } from '../bonus/couch'
import { isSprintTime, sprintKey } from '../bonus/sprint'
import { isEventType, type EventType, type GameEvent } from '../events'
import { accorder, type Genre } from './accorder'
import { levelsOf, playLevel, type LevelId } from '../levels'

import type { Catalog, CatalogTheme, GameMission, ProfileLike } from './catalog'
import { epochDayResolver, fromEpochDay, isoWeekIndex, parseInstant, toEpochDay } from './day'
import { seededRandom } from './random'
import {
  ACQUIRED_DELAY,
  CHECK_IN,
  GENERIC_MISSIONS,
  LEITNER_BOXES,
  LEITNER_DELAYS,
  LEVEL_TITLES,
  MISSIONS_MAX,
  MISSIONS_MIN,
  STREAK_BADGES,
  WORD_BADGES,
  WORDS_BONUS_COUNT,
  XP,
  XP_BADGES,
  XP_PER_LEVEL,
  type BadgeId,
} from './rules'

export interface WordProgress {
  themeId: string
  wordId: string
  /** Boîte Leitner de 1 à 5, ou `acquired` pour un mot sorti de la boîte 5. */
  box: number | 'acquired'
  lastSeen: string
  due: string
  /** Jamais dit : le mot n'est en révision que parce que l'apprenant en a demandé la réponse. */
  unsaid?: true
}

/** Le mot a déjà été dit. Une réponse donnée au quiz le met en révision, sans le faire passer pour dit. */
export function isSaid(progress: Pick<WordProgress, 'unsaid'> | undefined): boolean {
  return progress !== undefined && !progress.unsaid
}

export interface MissionProgress {
  id: string
  label: string
  type: string
  target: number
  /** Thème de la mission ; absent pour une mission générique. */
  themeId?: string
  progress: number
  done: boolean
}

export interface RewardState {
  id: string
  label: string
  xp: number
  unlockedOn: string | null
  claimedOn: string | null
}

export interface SprintRecord {
  /** Meilleur temps, en millisecondes. */
  ms: number
  /** Jour où ce temps a été fait. */
  on: string
}

export interface BonusState {
  /** Record de la phrase la plus rapide, clé `sprintKey` : le mot seul et sa phrase ont chacun le leur. */
  sprintRecords: Record<string, SprintRecord>
  /** Fins découvertes par quête, clé `themeId/dialogueId`, dans l'ordre de découverte. */
  questEndings: Record<string, string[]>
  /** Thèmes dont la mission canapé a déjà compté aujourd'hui. */
  couchDoneToday: string[]
}

export interface GameState {
  today: string
  xp: { total: number; today: number }
  level: { number: number; title: string; xpInLevel: number; xpPerLevel: number }
  streak: {
    /** Jours d'activité consécutifs ; un jour sauvé par un joker garde la série sans la compter. */
    current: number
    activeToday: boolean
    /** Le joker de la semaine ISO en cours n'a pas encore servi. */
    jokerAvailable: boolean
    /** Jours manqués sauvés par un joker, du plus ancien au plus récent. */
    jokerDays: string[]
    /** Jours joués, séries cassées comprises, du plus ancien au plus récent (jusqu'à aujourd'hui). */
    activeDays: string[]
  }
  /** Progression Leitner par mot, clé `themeId/wordId`. */
  words: Record<string, WordProgress>
  /** Mots des thèmes actifs à réviser aujourd'hui, les plus en retard d'abord. */
  dueReviews: WordProgress[]
  missions: MissionProgress[]
  /** Tampons obtenus, dans l'ordre d'obtention. */
  badges: { id: BadgeId; on: string }[]
  rewards: RewardState[]
  bonus: BonusState
  /** Mots du carnet, clé `themeId/wordId`, du dernier ajouté au plus ancien. */
  notebook: string[]
}

interface TimedEvent {
  event: GameEvent
  ms: number
}

interface TodayEntry {
  type: string
  themeId: string
  dialogueId?: string
  key: string
}

const ACQUIRED = LEITNER_BOXES + 1

/** Types qui ne sont pas un exercice : ils ne font pas d'un jour un jour joué. */
const NOT_AN_ACTIVITY: ReadonlySet<EventType> = new Set([
  'reward_claimed',
  'notebook_added',
  'notebook_removed',
])

function compareEvents(a: TimedEvent, b: TimedEvent): number {
  if (a.ms !== b.ms) return a.ms - b.ms
  if (a.event.id !== b.event.id) return a.event.id < b.event.id ? -1 : 1
  // Même id envoyé deux fois avec des contenus différents : on départage sur le contenu.
  const ja = JSON.stringify(a.event)
  const jb = JSON.stringify(b.event)
  return ja < jb ? -1 : ja > jb ? 1 : 0
}

/**
 * Range par instant. IndexedDB rend le journal dans l'ordre des identifiants, tirés au hasard : le
 * tri est complet à chaque calcul. Trier des nombres (l'instant et le rang en un seul) coûte bien
 * moins que d'appeler une fonction de comparaison ; elle ne sert qu'entre événements simultanés.
 */
function sortJournal(timed: TimedEvent[]): TimedEvent[] {
  const count = timed.length
  let min = Infinity
  let max = -Infinity
  for (const { ms } of timed) {
    if (ms < min) min = ms
    if (ms > max) max = ms
  }
  // Une horloge déréglée peut écarter les instants au-delà de ce qu'un nombre tient exactement
  if ((max - min + 1) * count > Number.MAX_SAFE_INTEGER) return timed.sort(compareEvents)
  const keys = new Float64Array(count)
  for (let i = 0; i < count; i++) keys[i] = (timed[i]!.ms - min) * count + i
  keys.sort()
  const sorted: TimedEvent[] = []
  for (const key of keys) sorted.push(timed[key % count]!)
  for (let start = 0; start < count; ) {
    let end = start + 1
    while (end < count && sorted[end]!.ms === sorted[start]!.ms) end++
    if (end - start > 1) {
      const together = sorted.slice(start, end).sort(compareEvents)
      for (let i = 0; i < together.length; i++) sorted[start + i] = together[i]!
    }
    start = end
  }
  return sorted
}

/** Trie et dédoublonne le journal : l'ordre d'arrivée ne compte plus. */
function orderJournal(events: readonly GameEvent[]): TimedEvent[] {
  const timed: TimedEvent[] = []
  for (const event of events) {
    const ms = parseInstant(event.ts)
    if (Number.isNaN(ms) || !isEventType(event.type)) continue
    timed.push({ event, ms })
  }
  const seen = new Set<string>()
  return sortJournal(timed).filter(({ event }) =>
    seen.has(event.id) ? false : (seen.add(event.id), true),
  )
}

/** Titre d'un niveau, accordé ; au-delà du dernier titre, il se numérote à partir de 2. */
export function levelTitle(level: number, genre: Genre): string {
  const last = LEVEL_TITLES.length
  const base = LEVEL_TITLES[Math.min(level, last) - 1]!
  const title = accorder(base, genre)
  return level > last ? `${title} ${level - last + 1}` : title
}

/**
 * Ce que le calcul lit d'un thème : les niveaux de chaque mot, et combien de mots il reste à dire
 * dans chaque niveau. Compter plutôt que reparcourir : un mot dit juste revient des milliers de fois.
 */
interface ThemeWords {
  levels: Map<string, LevelId[]>
  left: Map<LevelId, number>
}

function indexWords(theme: CatalogTheme): ThemeWords {
  const levels: ThemeWords['levels'] = new Map()
  const left: ThemeWords['left'] = new Map()
  for (const level of levelsOf(theme)) {
    const ids = new Set(theme.levels[level]!.words.map((word) => word.id))
    left.set(level, ids.size)
    for (const id of ids) levels.set(id, [...(levels.get(id) ?? []), level])
  }
  return { levels, left }
}

function delayOf(box: number): number {
  return box === ACQUIRED ? ACQUIRED_DELAY : LEITNER_DELAYS[box - 1]!
}

export function computeState(
  events: readonly GameEvent[],
  profile: ProfileLike,
  catalog: Catalog,
  today: string,
): GameState {
  const todayEpoch = toEpochDay(today)
  const epochDayOf = epochDayResolver(profile.timezone)
  const themes = new Map(catalog.map((theme) => [theme.id, indexWords(theme)]))

  let xpTotal = 0
  let xpToday = 0
  const countedByDay = new Map<number, Set<string>>()
  const wordsByDay = new Map<number, Set<string>>()
  const wordsEver = new Set<string>()
  const leitner = new Map<
    string,
    { themeId: string; wordId: string; box: number; last: number; unsaid?: true }
  >()
  const activeDays = new Set<number>()
  const todayEntries: TodayEntry[] = []
  const badges = new Map<BadgeId, number>()
  const claims = new Map<string, number>()
  const sprintRecords = new Map<string, { ms: number; day: number }>()
  const questEndings = new Map<string, string[]>()
  const couchDays = new Map<string, Set<number>>()
  // Un `Set` garde l'ordre d'ajout : un mot retiré puis remis repasse en dernier
  const notebook = new Set<string>()

  const award = (badge: BadgeId, day: number) => {
    if (!badges.has(badge)) badges.set(badge, day)
  }

  const unlocked = new Map<string, number>()
  // Seuils d'XP (tampons et récompenses), franchis dans l'ordre chronologique.
  const thresholds = [
    ...XP_BADGES.map(([badge, xp]) => ({ xp, reach: (day: number) => award(badge, day) })),
    ...profile.rewards.map((reward) => ({
      xp: reward.xp,
      reach: (day: number) => unlocked.set(reward.id, day),
    })),
  ].sort((a, b) => a.xp - b.xp)
  let nextThreshold = 0

  const gain = (kind: string, key: string, day: number, xp: number) => {
    let counted = countedByDay.get(day)
    if (!counted) countedByDay.set(day, (counted = new Set()))
    const size = counted.size
    if (counted.add(`${kind}|${key}`).size === size) return
    xpTotal += xp
    if (day === todayEpoch) xpToday += xp
    while (nextThreshold < thresholds.length && thresholds[nextThreshold]!.xp <= xpTotal) {
      thresholds[nextThreshold]!.reach(day)
      nextThreshold++
    }
  }

  const wordSaid = (themeId: string, wordId: string, day: number) => {
    const key = `${themeId}/${wordId}`
    gain('word', key, day, XP.wordSaid)
    let ofDay = wordsByDay.get(day)
    if (!ofDay) wordsByDay.set(day, (ofDay = new Set()))
    ofDay.add(key)
    if (ofDay.size >= WORDS_BONUS_COUNT) gain('words_bonus', '', day, XP.fiveWordsBonus)
    if (wordsEver.has(key)) return
    wordsEver.add(key)
    for (const [badge, count] of WORD_BADGES) if (wordsEver.size >= count) award(badge, day)
    // Thème complet : tous les mots d'un de ses niveaux dits juste
    const theme = themes.get(themeId)
    for (const level of theme?.levels.get(wordId) ?? []) {
      const left = theme!.left.get(level)! - 1
      theme!.left.set(level, left)
      if (left === 0) award('theme-complete', day)
    }
  }

  for (const { event, ms } of orderJournal(events)) {
    const day = epochDayOf(ms)
    if (!NOT_AN_ACTIVITY.has(event.type)) activeDays.add(day)
    const isToday = day === todayEpoch

    switch (event.type) {
      case 'word_said':
      case 'word_reviewed': {
        const { themeId, wordId, ok } = event.payload
        const key = `${themeId}/${wordId}`
        if (ok) wordSaid(themeId, wordId, day)
        const entry = leitner.get(key)
        if (event.type === 'word_said') {
          // Un mot entre en boîte 1 la première fois qu'il est dit juste.
          if (ok && (!entry || entry.unsaid))
            leitner.set(key, { themeId, wordId, box: 1, last: day })
        } else if (!ok) {
          leitner.set(key, { themeId, wordId, box: 1, last: day })
        } else if (!entry || entry.last + delayOf(entry.box) <= day) {
          // Une réussite ne fait monter que si le mot était dû : réviser deux fois le même
          // jour ne saute pas de boîte.
          const box = Math.min((entry?.box ?? 0) + 1, ACQUIRED)
          leitner.set(key, { themeId, wordId, box, last: day })
        }
        if (isToday) {
          // Un mot dit juste, en activité Mots ou en révision, compte pour « Dis N mots ».
          if (ok) todayEntries.push({ type: 'word_spoken', themeId, key })
          if (event.type === 'word_reviewed') todayEntries.push({ type: event.type, themeId, key })
        }
        break
      }
      case 'quiz_answered': {
        const { themeId, quizId, questionId, ok, givenUp } = event.payload
        if (ok) gain('quiz_answered', `${themeId}/${quizId}/${questionId}`, day, XP.quizAnswer)
        else if (givenUp) {
          // Réponse donnée : le mot est à revoir dès aujourd'hui. Ce n'est ni un mot dit, ni une
          // révision faite : aucune mission n'avance.
          const key = `${themeId}/${questionId}`
          const entry = leitner.get(key)
          const unsaid = !entry || entry.unsaid ? { unsaid: true as const } : {}
          leitner.set(key, { themeId, wordId: questionId, box: 1, last: day, ...unsaid })
        }
        break
      }
      case 'quiz_completed': {
        const { themeId, quizId, correct, total } = event.payload
        const key = `${themeId}/${quizId}`
        gain('quiz_completed', key, day, XP.quizCompleted)
        if (total > 0 && correct >= total) award('quiz-perfect', day)
        if (isToday) todayEntries.push({ type: event.type, themeId, key })
        break
      }
      case 'dialogue_completed':
      case 'scene_played': {
        const { themeId, dialogueId } = event.payload
        const key = `${themeId}/${dialogueId}`
        const xp = event.type === 'scene_played' ? XP.scenePlayed : XP.dialogueCompleted
        gain(event.type, key, day, xp)
        if (themeId === CHECK_IN.themeId && dialogueId === CHECK_IN.dialogueId)
          award('check-in', day)
        if (isToday) todayEntries.push({ type: event.type, themeId, dialogueId, key })
        break
      }
      case 'challenge_completed': {
        const { themeId } = event.payload
        gain('challenge_completed', themeId, day, XP.challengeCompleted)
        if (isToday) todayEntries.push({ type: event.type, themeId, key: themeId })
        break
      }
      case 'reward_claimed': {
        const { rewardId } = event.payload
        if (!claims.has(rewardId)) claims.set(rewardId, day)
        break
      }
      case 'sprint_said': {
        const { themeId, wordId, ms, sentence } = event.payload
        // Une mesure pas crédible ne compte pas : ni record, ni XP.
        if (!isSprintTime(ms)) break
        const key = sprintKey(themeId, wordId, sentence)
        const record = sprintRecords.get(key)
        // L'XP reste comptée une fois par mot et par jour, quel que soit le texte dit
        if (record && ms < record.ms)
          gain('sprint_record', `${themeId}/${wordId}`, day, XP.sprintRecord)
        if (!record || ms < record.ms) sprintRecords.set(key, { ms, day })
        break
      }
      case 'sprint_completed':
        gain('sprint_completed', event.payload.themeId, day, XP.sprintCompleted)
        break
      case 'shadowing_completed': {
        const { themeId, wordId, ok } = event.payload
        if (ok) gain('shadowing', `${themeId}/${wordId}`, day, XP.shadowing)
        break
      }
      case 'couch_completed': {
        const { themeId, heard } = event.payload
        let days = couchDays.get(themeId)
        if (!days) couchDays.set(themeId, (days = new Set()))
        // La mission ne compte qu'une fois par jour et par thème : la première de la journée.
        if (days.has(day)) break
        days.add(day)
        const theme = themes.get(themeId)
        const phrases = new Set(
          (Array.isArray(heard) ? heard : []).filter(
            (id) => typeof id === 'string' && (!theme || theme.levels.has(id)),
          ),
        )
        const count = Math.min(phrases.size, COUCH_CARD_SIZE)
        if (count > 0) gain('couch_completed', themeId, day, count * XP.couchPhrase)
        break
      }
      case 'chain_completed': {
        const { themeId, chainId } = event.payload
        gain('chain_completed', `${themeId}/${chainId}`, day, XP.chainCompleted)
        break
      }
      case 'chat_completed': {
        const { themeId, chatId } = event.payload
        gain('chat_completed', `${themeId}/${chatId}`, day, XP.chatCompleted)
        break
      }
      case 'quest_completed': {
        const { themeId, dialogueId, endingId } = event.payload
        const key = `${themeId}/${dialogueId}`
        gain('quest_completed', key, day, XP.questCompleted)
        // Payload d'un autre appareil, non vérifié par le serveur : sans fin lisible, pas de découverte.
        if (typeof endingId !== 'string' || !endingId) break
        let endings = questEndings.get(key)
        if (!endings) questEndings.set(key, (endings = []))
        if (!endings.includes(endingId)) {
          // Une fin découverte pour la première fois rapporte un bonus, une seule fois.
          endings.push(endingId)
          gain('quest_ending', `${key}/${endingId}`, day, XP.questEnding)
        }
        break
      }
      case 'notebook_added':
        notebook.add(`${event.payload.themeId}/${event.payload.wordId}`)
        break
      case 'notebook_removed':
        notebook.delete(`${event.payload.themeId}/${event.payload.wordId}`)
        break
      case 'session_completed':
        break
    }
  }

  const streak = computeStreak(activeDays, todayEpoch, award)

  // Leitner : révisions dues parmi les mots des thèmes actifs encore au catalogue.
  const active = new Set(profile.activeThemes)
  const words: Record<string, WordProgress> = {}
  const dueReviews: WordProgress[] = []
  for (const [key, entry] of leitner) {
    const dueEpoch = entry.last + delayOf(entry.box)
    const progress: WordProgress = {
      themeId: entry.themeId,
      wordId: entry.wordId,
      box: entry.box === ACQUIRED ? 'acquired' : entry.box,
      lastSeen: fromEpochDay(entry.last),
      due: fromEpochDay(dueEpoch),
      ...(entry.unsaid ? { unsaid: true as const } : {}),
    }
    words[key] = progress
    const theme = themes.get(entry.themeId)
    const inCatalog = theme?.levels.has(entry.wordId) ?? false
    if (dueEpoch <= todayEpoch && active.has(entry.themeId) && inCatalog) dueReviews.push(progress)
  }
  dueReviews.sort((a, b) =>
    a.due !== b.due
      ? a.due < b.due
        ? -1
        : 1
      : a.themeId + a.wordId < b.themeId + b.wordId
        ? -1
        : 1,
  )

  const level = Math.floor(xpTotal / XP_PER_LEVEL) + 1

  return {
    today,
    xp: { total: xpTotal, today: xpToday },
    level: {
      number: level,
      title: levelTitle(level, profile.genre),
      xpInLevel: xpTotal % XP_PER_LEVEL,
      xpPerLevel: XP_PER_LEVEL,
    },
    streak,
    words,
    dueReviews,
    missions: drawMissions(profile, catalog, today).map((mission) =>
      missionProgress(mission, todayEntries, xpToday),
    ),
    badges: [...badges]
      .sort((a, b) => a[1] - b[1])
      .map(([id, day]) => ({ id, on: fromEpochDay(day) })),
    rewards: profile.rewards.map((reward) => {
      const unlockedOn = unlocked.get(reward.id)
      const claimedOn = claims.get(reward.id)
      return {
        id: reward.id,
        label: reward.label,
        xp: reward.xp,
        unlockedOn: unlockedOn === undefined ? null : fromEpochDay(unlockedOn),
        claimedOn: claimedOn === undefined ? null : fromEpochDay(claimedOn),
      }
    }),
    bonus: {
      sprintRecords: Object.fromEntries(
        [...sprintRecords].map(([key, { ms, day }]) => [key, { ms, on: fromEpochDay(day) }]),
      ),
      questEndings: Object.fromEntries(questEndings),
      couchDoneToday: [...couchDays]
        .filter(([, days]) => days.has(todayEpoch))
        .map(([themeId]) => themeId)
        .sort(),
    },
    notebook: [...notebook].reverse(),
  }
}

/**
 * Série, jour par jour depuis la première activité jusqu'à aujourd'hui.
 * Un jour manqué consomme le joker de sa semaine ISO s'il reste libre, sinon casse la série.
 * Aujourd'hui sans activité ne casse rien : la journée n'est pas finie.
 */
function computeStreak(
  activeDays: Set<number>,
  todayEpoch: number,
  award: (badge: BadgeId, day: number) => void,
): GameState['streak'] {
  let current = 0
  const jokerWeeks = new Set<number>()
  const jokerDays: number[] = []
  const first = Math.min(...[...activeDays].filter((d) => d <= todayEpoch), todayEpoch)
  for (let day = first; day <= todayEpoch; day++) {
    if (activeDays.has(day)) {
      current++
      for (const [badge, length] of STREAK_BADGES) if (current >= length) award(badge, day)
    } else if (day === todayEpoch) {
      break
    } else if (current > 0 && !jokerWeeks.has(isoWeekIndex(day))) {
      jokerWeeks.add(isoWeekIndex(day))
      jokerDays.push(day)
    } else {
      current = 0
    }
  }
  return {
    current,
    activeToday: activeDays.has(todayEpoch),
    jokerAvailable: !jokerWeeks.has(isoWeekIndex(todayEpoch)),
    jokerDays: jokerDays.map(fromEpochDay),
    activeDays: [...activeDays]
      .filter((d) => d <= todayEpoch)
      .sort((a, b) => a - b)
      .map(fromEpochDay),
  }
}

type DrawnMission = GameMission & { themeId?: string; key: string }

/**
 * Tire 3 à 5 missions du jour, de façon déterministe (graine = profil + jour). Aucune sans thème à
 * bord : les génériques demandent elles aussi un thème (« Joue une scène »).
 */
export function drawMissions(
  profile: ProfileLike,
  catalog: Catalog,
  today: string,
): DrawnMission[] {
  const activeThemes = [...new Set(profile.activeThemes)].sort()
  if (!catalog.some((theme) => activeThemes.includes(theme.id))) return []
  const pool: DrawnMission[] = GENERIC_MISSIONS.map((mission) => ({ ...mission, key: mission.id }))
  for (const themeId of activeThemes) {
    // Missions du niveau joué pour ce thème (celui du profil, ou le plus proche écrit)
    const theme = catalog.find((t) => t.id === themeId)
    const level = theme ? playLevel(theme, profile) : undefined
    for (const mission of (level && theme?.levels[level]?.missions) || []) {
      pool.push({ ...mission, themeId, key: `${themeId}/${mission.id}` })
    }
  }
  const random = seededRandom(`${profile.id}:${today}`)
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j]!, pool[i]!]
  }
  const count = MISSIONS_MIN + Math.floor(random() * (MISSIONS_MAX - MISSIONS_MIN + 1))
  return pool.slice(0, count)
}

function missionProgress(
  mission: DrawnMission,
  todayEntries: TodayEntry[],
  xpToday: number,
): MissionProgress {
  let progress: number
  if (mission.type === 'xp_earned') {
    progress = xpToday
  } else {
    const type =
      mission.type === 'words_said'
        ? 'word_spoken'
        : mission.type === 'words_reviewed'
          ? 'word_reviewed'
          : mission.type
    const keys = new Set<string>()
    for (const entry of todayEntries) {
      if (entry.type !== type) continue
      if (mission.themeId && entry.themeId !== mission.themeId) continue
      if (mission.dialogueId && entry.dialogueId !== mission.dialogueId) continue
      keys.add(entry.key)
    }
    progress = keys.size
  }
  return {
    id: mission.key,
    label: mission.label,
    type: mission.type,
    target: mission.target,
    ...(mission.themeId ? { themeId: mission.themeId } : {}),
    progress: Math.min(progress, mission.target),
    done: progress >= mission.target,
  }
}
