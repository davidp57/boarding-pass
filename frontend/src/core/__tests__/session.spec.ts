import { describe, expect, it } from 'vitest'

import { files } from '@/content/__tests__/files'

import {
  buildSession,
  eventsDuring,
  parseSavedSession,
  resumeSession,
  SESSION_SECONDS,
  sessionReport,
  sessionReportOver,
  stepXp,
  xpDuring,
  type SavedSession,
  type SessionLevel,
  type SessionPlan,
  type SessionTheme,
} from '../session'
import type { GameState, WordProgress } from '../state'

const TODAY = '2026-12-20'
const profile = { id: 'profil-test', activeThemes: ['travel'] }

function level(id: string, words: number, gaps = true): SessionLevel {
  return {
    words: Array.from({ length: words }, (_, i) => ({
      id: `${id}-w${i}`,
      en: `${id} word ${i}`,
      fr: `mot ${i}`,
    })),
    dialogues: [
      { id: `${id}-quest`, kind: 'quest', lines: [{ en: 'Go [north]' }] },
      { id: `${id}-scene`, lines: [{ en: gaps ? 'A [room], please' : 'A room, please' }] },
    ],
  }
}

/** Thème au seul niveau débutant. */
function theme(id: string, words: number, gaps = true): SessionTheme {
  return { id, levels: { beginner: level(id, words, gaps) } }
}

const catalog = [theme('travel', 12), theme('sport', 6)]

function progress(themeId: string, wordId: string, lastSeen = '2026-12-10'): WordProgress {
  return { themeId, wordId, box: 1, lastSeen, due: lastSeen }
}

/** État minimal : les mots déjà vus, et ceux qui sont dus. */
function state(seen: WordProgress[] = [], due: WordProgress[] = []) {
  return {
    words: Object.fromEntries(seen.map((w) => [`${w.themeId}/${w.wordId}`, w])),
    dueReviews: due,
  }
}

const kinds = (plan: SessionPlan) => plan.steps.map((s) => s.kind)
const step = <K extends SessionPlan['steps'][number]['kind']>(plan: SessionPlan, kind: K) =>
  plan.steps.find((s) => s.kind === kind) as Extract<SessionPlan['steps'][number], { kind: K }>

describe('buildSession', () => {
  it('la production finale évite les mots que leur traduction donne', () => {
    const travel = theme('travel', 12)
    const words = travel.levels.beginner!.words as { id: string; en: string; fr: string }[]
    // Trois des cinq mots nouveaux sont dans ce cas ; un mot déjà vu complète
    for (const n of [1, 2, 3]) words[n] = { ...words[n]!, en: 'bus', fr: 'bus' }
    const seen = [progress('travel', 'travel-w0')]
    for (const seed of ['a', 'b', 'c']) {
      const plan = buildSession(state(seen), [travel], profile, TODAY, { seed })
      expect([...step(plan, 'final').wordIds].sort()).toEqual([
        'travel-w0',
        'travel-w4',
        'travel-w5',
      ])
    }
    // Rien d'autre n'a été vu : mieux vaut un mot évident qu'un mot pas encore appris
    const first = buildSession(state(), [travel], profile, TODAY)
    expect(step(first, 'final').wordIds).toEqual(expect.arrayContaining(['travel-w0', 'travel-w4']))
    expect(step(first, 'final').wordIds).toHaveLength(3)
    for (const id of step(first, 'final').wordIds) {
      expect(step(first, 'words').wordIds).toContain(id)
    }
  })

  it('enchaîne révisions, mots nouveaux, quiz, dialogue et production orale', () => {
    const seen = [progress('travel', 'travel-w0'), progress('travel', 'travel-w1')]
    const plan = buildSession(state(seen, seen), catalog, profile, TODAY)

    expect(plan.themeId).toBe('travel')
    expect(kinds(plan)).toEqual([
      'review',
      'words',
      'quiz',
      expect.stringMatching(/gaps|scene/),
      'final',
    ])
    expect(step(plan, 'review').wordIds).toEqual(['travel-w0', 'travel-w1'])
    // Les mots nouveaux suivent l'ordre du thème, sans les mots déjà vus
    expect(step(plan, 'words').wordIds).toEqual([
      'travel-w2',
      'travel-w3',
      'travel-w4',
      'travel-w5',
      'travel-w6',
    ])
    expect(step(plan, 'quiz').wordIds).toEqual(step(plan, 'words').wordIds)
    expect(step(plan, 'final').wordIds).toHaveLength(3)
    for (const id of step(plan, 'final').wordIds) expect(step(plan, 'words').wordIds).toContain(id)
    expect(plan.seconds).toBe(plan.steps.reduce((sum, s) => sum + s.seconds, 0))
    expect(plan.seconds).toBeLessThanOrEqual(SESSION_SECONDS)
  })

  it('compose une séance de nouveautés sans révision due', () => {
    const plan = buildSession(state(), catalog, profile, TODAY)
    expect(kinds(plan)[0]).toBe('words')
    expect(kinds(plan)).not.toContain('review')
    expect(step(plan, 'words').wordIds).toHaveLength(5)
  })

  it('prend 8 révisions au plus, une étape par thème, dans l’ordre des plus en retard', () => {
    const due = [
      ...Array.from({ length: 6 }, (_, i) => progress('travel', `travel-w${i}`)),
      ...Array.from({ length: 4 }, (_, i) => progress('sport', `sport-w${i}`)),
    ]
    const plan = buildSession(state(due, due), catalog, profile, TODAY)
    const reviews = plan.steps.filter((s) => s.kind === 'review')
    expect(reviews.map((s) => s.themeId)).toEqual(['travel', 'sport'])
    expect(reviews.flatMap((s) => s.wordIds)).toHaveLength(8)
  })

  it('tient dans les 10 minutes en retirant des mots nouveaux, jamais sous 3', () => {
    const due = Array.from({ length: 8 }, (_, i) => progress('sport', `sport-w${i % 6}-${i}`))
    const plan = buildSession(state([], due), catalog, profile, TODAY)
    expect(plan.seconds).toBeLessThanOrEqual(SESSION_SECONDS)
    expect(step(plan, 'words').wordIds).toHaveLength(3)
    expect(plan.steps.filter((s) => s.kind === 'review').flatMap((s) => s.wordIds)).toHaveLength(8)
  })

  it('garde 4 questions au quiz quand les mots nouveaux sont réduits à 3', () => {
    // Thème neuf (aucun mot vu) et 8 révisions d'un autre thème : 3 mots nouveaux seulement
    const due = Array.from({ length: 8 }, (_, i) => progress('sport', `sport-w${i % 6}-${i}`))
    const plan = buildSession(state([], due), catalog, profile, TODAY)
    expect(step(plan, 'words').wordIds).toHaveLength(3)
    expect(step(plan, 'quiz').wordIds).toHaveLength(4)
    expect(step(plan, 'quiz').wordIds.slice(0, 3)).toEqual(step(plan, 'words').wordIds)
    expect(plan.seconds).toBeLessThanOrEqual(SESSION_SECONDS)
  })

  it('reste vide sans thème actif, ou quand les thèmes actifs ont quitté le catalogue', () => {
    expect(buildSession(state(), catalog, { ...profile, activeThemes: [] }, TODAY)).toEqual({
      themeId: null,
      level: null,
      exhausted: false,
      steps: [],
      seconds: 0,
    })
    expect(
      buildSession(state(), catalog, { ...profile, activeThemes: ['retiré'] }, TODAY).steps,
    ).toEqual([])
  })

  it('fait réviser les mots les plus anciens d’un thème épuisé', () => {
    const sport = catalog[1]!
    const seen = sport.levels.beginner!.words.map((w, i) =>
      progress('sport', w.id, `2026-12-1${9 - i}`),
    )
    const plan = buildSession(state(seen), catalog, { ...profile, activeThemes: ['sport'] }, TODAY)
    expect(plan.exhausted).toBe(true)
    expect(kinds(plan)).not.toContain('words')
    // Du plus ancien au plus récent : w5 a été vu le 14, w0 le 19
    expect(step(plan, 'quiz').wordIds).toEqual(['sport-w5', 'sport-w4', 'sport-w3', 'sport-w2'])
    expect(step(plan, 'final').wordIds).toHaveLength(3)
  })

  it('préfère un thème actif qui a encore des mots neufs', () => {
    const sport = catalog[1]!
    const seen = sport.levels.beginner!.words.map((w) => progress('sport', w.id))
    for (let n = 0; n < 10; n++) {
      const plan = buildSession(
        state(seen),
        catalog,
        { ...profile, activeThemes: ['sport', 'travel'] },
        TODAY,
        { seed: `essai-${n}` },
      )
      expect(plan.themeId).toBe('travel')
    }
  })

  it('choisit une scène, jamais une quête, et la joue si elle n’a pas de trous', () => {
    const plain = theme('plain', 8, false)
    for (let n = 0; n < 10; n++) {
      const plan = buildSession(state(), [plain], { ...profile, activeThemes: ['plain'] }, TODAY, {
        seed: `essai-${n}`,
      })
      expect(step(plan, 'scene')).toMatchObject({ dialogueId: 'plain-scene' })
    }
  })

  it('alterne trous et scène selon la graine, et garde le même tirage pour une graine', () => {
    const modes = new Set(
      Array.from(
        { length: 20 },
        (_, n) => kinds(buildSession(state(), catalog, profile, TODAY, { seed: `s${n}` }))[2],
      ),
    )
    expect(modes).toEqual(new Set(['gaps', 'scene']))
    expect(buildSession(state(), catalog, profile, TODAY)).toEqual(
      buildSession(state(), catalog, profile, TODAY),
    )
  })

  it('tient dans les 10 minutes sur chaque thème du catalogue', () => {
    for (const real of files) {
      const words = real.levels.beginner!.words
      const due = words.slice(0, 8).map((w) => progress(real.id, w.id))
      const plan = buildSession(state(due, due), files, { id: 'p', activeThemes: [real.id] }, TODAY)
      expect(plan.seconds).toBeLessThanOrEqual(SESSION_SECONDS)
      expect(kinds(plan)).toEqual(['review', 'words', 'quiz', expect.any(String), 'final'])
    }
  })
})

describe('buildSession, par niveau', () => {
  // Un thème à deux niveaux : 6 mots débutants, 6 intermédiaires, chacun sa scène
  const leveled: SessionTheme = {
    id: 'travel',
    levels: { beginner: level('beg', 6), intermediate: level('int', 6) },
  }
  const words = (plan: SessionPlan) => step(plan, 'words').wordIds

  it('tire mots nouveaux, quiz et dialogue du niveau du profil', () => {
    const beginner = buildSession(state(), [leveled], profile, TODAY)
    expect(beginner.level).toBe('beginner')
    expect(words(beginner).every((id) => id.startsWith('beg-'))).toBe(true)

    const intermediate = buildSession(
      state(),
      [leveled],
      { ...profile, level: 'intermediate' },
      TODAY,
    )
    expect(intermediate.level).toBe('intermediate')
    expect(words(intermediate).every((id) => id.startsWith('int-'))).toBe(true)
    expect(step(intermediate, 'quiz').wordIds.every((id) => id.startsWith('int-'))).toBe(true)
    const dialogue = intermediate.steps.find((s) => s.kind === 'gaps' || s.kind === 'scene')
    expect(dialogue).toMatchObject({ dialogueId: 'int-scene' })
  })

  it('suit un thème monté au-dessus du profil', () => {
    const plan = buildSession(
      state(),
      [leveled],
      { ...profile, level: 'beginner', themeLevels: { travel: 'intermediate' } },
      TODAY,
    )
    expect(plan.level).toBe('intermediate')
  })

  it('se rabat sur le niveau écrit le plus proche', () => {
    const plan = buildSession(state(), [leveled], { ...profile, level: 'advanced' }, TODAY)
    expect(plan.level).toBe('intermediate')
  })

  it('garde les révisions dues de tous les niveaux', () => {
    const due = [progress('travel', 'beg-w0'), progress('travel', 'int-w0')]
    const plan = buildSession(
      state(due, due),
      [leveled],
      { ...profile, level: 'intermediate' },
      TODAY,
    )
    expect(step(plan, 'review').wordIds).toEqual(['beg-w0', 'int-w0'])
  })
})

describe('stepXp', () => {
  // XP totale à chaque instant : 10 XP gagnés à t=15, 5 à t=25, 3 à t=35
  const xpAt = (t: number) => (t > 15 ? 10 : 0) + (t > 25 ? 5 : 0) + (t > 35 ? 3 : 0)

  it('donne l’XP de chaque étape finie, entre son début et celui de la suivante', () => {
    // Trois étapes finies : débuts à 10, 20, 30, fin à 40
    expect(stepXp(xpAt, [10, 20, 30, 40], 3, 40)).toEqual({ steps: [10, 5, 3], current: 0 })
  })

  it('séance interrompue au milieu d’une étape : l’XP en cours n’est pas comptée à la précédente', () => {
    // Étape 0 finie (10 → 20), étape 1 commencée à 20, sortie à 40
    expect(stepXp(xpAt, [10, 20], 1, 40)).toEqual({ steps: [10], current: 8 })
  })

  it('sortie pendant la première étape', () => {
    expect(stepXp(xpAt, [10], 0, 20)).toEqual({ steps: [], current: 10 })
  })
})

describe('moments joués', () => {
  const spans = [
    { from: 1000, to: 3000 },
    { from: 5000, to: 6000 },
  ]

  it('ne garde que les événements des moments joués, début compris et fin exclue', () => {
    const at = (ms: number) => {
      const ts = new Date(ms).toISOString()
      return { id: ts, ts, type: 'session_completed', payload: {} } as const
    }
    const events = [999, 1000, 2999, 3000, 4000, 5000, 6000].map(at)
    expect(eventsDuring(events, spans).map((e) => Date.parse(e.ts))).toEqual([1000, 2999, 5000])
  })

  it('l’XP d’une pause ne compte ni dans le total, ni dans l’étape reprise', () => {
    // 10 XP avant, 3 à la première étape, 25 pendant la pause, 5 après la reprise
    const gains = [
      [500, 10],
      [2000, 3],
      [4000, 25],
      [5500, 5],
    ] as const
    const xpAt = (t: number) => gains.reduce((sum, [at, xp]) => (at < t ? sum + xp : sum), 0)
    expect(xpDuring(xpAt, spans, 6000)).toBe(8)
    // L'étape 1 a commencé juste avant la pause
    expect(stepXp((t) => xpDuring(xpAt, spans, t), [1000, 2900, 6000], 2, 6000)).toEqual({
      steps: [3, 5],
      current: 0,
    })
  })
})

describe('séance gardée', () => {
  const plan = buildSession(state(), catalog, profile, TODAY)
  const saved: SavedSession = {
    version: 1,
    day: TODAY,
    plan,
    callsign: null,
    silent: false,
    done: ['5 mots dits', 'Quiz'],
    marks: [1000, 2000, 3000],
    spans: [{ from: 1000, to: 3500 }],
  }
  const stored = (value: unknown) => parseSavedSession(JSON.parse(JSON.stringify(value)))

  it('se relit telle quelle, et reprend à l’étape atteinte', () => {
    expect(stored(saved)).toEqual(saved)
    const resumed = resumeSession(stored(saved)!, catalog, profile, TODAY)!
    expect(resumed).toEqual(saved)
    expect(resumed.plan.steps[resumed.done.length]!.kind).toBe(plan.steps[2]!.kind)
  })

  it('est oubliée quand la journée a changé', () => {
    expect(resumeSession(saved, catalog, profile, '2026-12-21')).toBeNull()
  })

  it('refuse une forme inconnue ou abîmée', () => {
    const [first, ...others] = plan.steps
    for (const broken of [
      null,
      'texte',
      { ...saved, version: 2 },
      { ...saved, marks: [1000] },
      { ...saved, spans: [] },
      { ...saved, plan: { ...plan, steps: [{ ...first, wordIds: undefined }, ...others] } },
      { ...saved, plan: { ...plan, steps: [{ ...first, kind: 'autre' }, ...others] } },
      // Toutes les étapes faites : il n'y a rien à reprendre
      { ...saved, plan: { ...plan, steps: plan.steps.slice(0, 2) } },
    ])
      expect(stored(broken)).toBeNull()
  })

  it('oublie la séance d’un thème retiré du catalogue ou des thèmes à bord', () => {
    expect(resumeSession(saved, [theme('sport', 6)], profile, TODAY)).toBeNull()
    expect(resumeSession(saved, catalog, { activeThemes: ['sport'] }, TODAY)).toBeNull()
  })

  it('un thème retiré ne fait tomber que ses étapes à venir', () => {
    const due = [progress('sport', 'sport-w0'), progress('travel', 'travel-w0')]
    const both = { activeThemes: ['travel', 'sport'] }
    const seeds = ['a', 'b', 'c', 'd', 'e', 'f']
    const full = seeds
      .map((seed) => buildSession(state(due, due), catalog, { id: 'p', ...both }, TODAY, { seed }))
      .find((p) => p.themeId === 'travel')!
    expect(full.steps.slice(0, 2).map((s) => s.themeId)).toEqual(['sport', 'travel'])
    const start = { ...saved, plan: full, done: [], marks: [1000] }
    const resumed = resumeSession(start, catalog, { activeThemes: ['travel'] }, TODAY)!
    expect(resumed.plan.steps).toEqual(full.steps.slice(1))
    expect(resumed.plan.seconds).toBe(full.seconds - full.steps[0]!.seconds)
    // Déjà faite, elle reste au programme : la position ne bouge pas
    const later = { ...saved, plan: full, done: ['1 mot dit'], marks: [1000, 2000] }
    expect(resumeSession(later, catalog, { activeThemes: ['travel'] }, TODAY)!.plan).toEqual(full)
  })

  it('retire les mots et les dialogues disparus, et joue un dialogue qui n’a plus de trou', () => {
    const start = { ...saved, done: [], marks: [1000] }
    const smaller = resumeSession(start, [theme('travel', 2, false)], profile, TODAY)!.plan
    expect(step(smaller, 'words').wordIds).toEqual(['travel-w0', 'travel-w1'])
    expect(kinds(smaller)).toContain('scene')
    expect(kinds(smaller)).not.toContain('gaps')
    const level = { ...theme('travel', 12).levels.beginner!, dialogues: [] }
    const silent = resumeSession(
      start,
      [{ id: 'travel', levels: { beginner: level } }],
      profile,
      TODAY,
    )!.plan
    expect(kinds(silent)).toEqual(['words', 'quiz', 'final'])
  })

  it('finit au niveau du départ, sauf s’il n’est plus écrit', () => {
    const levels = { beginner: level('travel', 12), intermediate: level('inter', 12) }
    const raised = { activeThemes: ['travel'], level: 'intermediate' as const }
    expect(resumeSession(saved, [{ id: 'travel', levels }], raised, TODAY)).toEqual(saved)
    const moved = [{ id: 'travel', levels: { intermediate: level('inter', 12) } }]
    expect(resumeSession(saved, moved, raised, TODAY)).toBeNull()
  })
})

describe('sessionReport', () => {
  const level = (number: number, xpInLevel: number) => ({
    number,
    title: 'Voyageur·se',
    xpInLevel,
    xpPerLevel: 100,
  })
  const mission = (id: string, progress: number, target: number) => ({
    id,
    label: id,
    type: 'words_said',
    target,
    progress,
    done: progress >= target,
  })
  const streak: GameState['streak'] = {
    current: 4,
    activeToday: true,
    jokerAvailable: true,
    jokerDays: [],
    activeDays: [],
  }

  it('donne l’XP gagnée, le passage de niveau, les tampons et les missions avancées', () => {
    const before = {
      xp: { total: 180, today: 0 },
      level: level(2, 80),
      badges: [{ id: 'first-word' as const, on: '2026-12-01' }],
      missions: [mission('a', 0, 5), mission('b', 2, 3), mission('c', 1, 1)],
    }
    const after = {
      xp: { total: 255, today: 75 },
      level: level(3, 55),
      badges: [...before.badges, { id: 'words-10' as const, on: TODAY }],
      missions: [mission('a', 3, 5), mission('b', 3, 3), mission('c', 1, 1)],
      streak,
    }
    const report = sessionReport(before, after)
    expect(report.xpGained).toBe(75)
    expect(report.levelUp).toBe(true)
    expect(report.newBadges).toEqual([{ id: 'words-10', on: TODAY }])
    expect(report.missions.map((m) => [m.id, m.progress, m.justDone])).toEqual([
      ['a', 3, false],
      ['b', 3, true],
    ])
    expect(report.missionsDone).toBe(2)
    expect(report.missionsTotal).toBe(3)
    expect(report.streak).toBe(streak)
  })

  it('ne compte rien quand la séance n’a rien rapporté', () => {
    const same = {
      xp: { total: 40, today: 40 },
      level: level(1, 40),
      badges: [],
      missions: [mission('a', 2, 5)],
      streak,
    }
    const report = sessionReport(same, same)
    expect(report).toMatchObject({ xpGained: 0, levelUp: false, newBadges: [], missions: [] })
  })

  it('en plusieurs fois : additionne les moments joués, sans ce que la pause a rapporté', () => {
    const at = (xp: number, number: number, badges: GameState['badges'], said: number) => ({
      xp: { total: xp, today: xp },
      level: level(number, xp % 100),
      badges,
      missions: [mission('mots', said, 5), mission('xp', 0, 3)],
      streak,
    })
    const first = { id: 'first-word' as const, on: TODAY }
    const pause = { id: 'check-in' as const, on: TODAY }
    const report = sessionReportOver([
      { before: at(90, 1, [], 0), after: at(96, 1, [first], 2) },
      { before: at(196, 2, [first, pause], 4), after: at(199, 2, [first, pause], 5) },
    ])
    expect(report.xpGained).toBe(9)
    expect(report.newBadges).toEqual([first])
    // Le niveau a monté pendant la pause : ce n'est pas la séance qui l'a gagné
    expect(report.levelUp).toBe(false)
    expect(report.level.number).toBe(2)
    expect(report.missions).toEqual([
      { id: 'mots', label: 'mots', progress: 5, target: 5, done: true, justDone: true },
    ])
  })
})

describe('mot jamais dit, dont la réponse a été donnée au quiz', () => {
  it('vient en révision, et pas une seconde fois parmi les mots nouveaux', () => {
    const word = { ...progress('travel', 'travel-1', '2026-12-20'), unsaid: true as const }
    const id = catalog[0]!.levels.beginner!.words[0]!.id
    const given = { ...word, wordId: id }
    const plan = buildSession(
      state([given], [given]),
      catalog,
      { id: 'p', activeThemes: ['travel'] } as never,
      '2026-12-20',
    )
    expect(step(plan, 'review').wordIds).toEqual([id])
    expect(step(plan, 'words').wordIds).toHaveLength(5)
    expect(step(plan, 'words').wordIds).not.toContain(id)
  })
})
