import { describe, expect, it } from 'vitest'

import { themes } from '@/content/themes'

import type { EventType, GameEvent, PayloadByType } from '../../events'
import type { Catalog, ProfileLike } from '../catalog'
import { computeState, drawMissions, levelTitle } from '../computeState'
import { seededRandom } from '../random'

let counter = 0
function ev<T extends EventType>(type: T, ts: string, payload: PayloadByType[T]): GameEvent {
  counter++
  return { id: `ev-${String(counter).padStart(6, '0')}`, ts, type, payload } as GameEvent
}

const TRAVEL = 'travel-airport-hotel'
const travelWords = Array.from({ length: 12 }, (_, i) => ({ id: `w${i}` }))

const catalog: Catalog = [
  {
    id: TRAVEL,
    levels: {
      beginner: {
        words: travelWords,
        missions: [
          { id: 'travel-say-5-words', label: 'Dis 5 mots du thème', type: 'words_said', target: 5 },
          {
            id: 'travel-check-in',
            label: 'Réussis le check-in',
            type: 'dialogue_completed',
            target: 1,
            dialogueId: 'seoul-check-in',
          },
        ],
      },
    },
  },
  {
    id: 'sport',
    levels: {
      beginner: {
        words: [{ id: 'run' }, { id: 'jump' }],
        missions: [
          { id: 'sport-defi', label: 'Relève le défi', type: 'challenge_completed', target: 1 },
        ],
      },
    },
  },
]

const profile: ProfileLike = {
  id: 'profil-test',
  timezone: 'Europe/Paris',
  genre: 'f',
  activeThemes: [TRAVEL],
  rewards: [
    { id: 'glace', label: 'Une glace', xp: 30 },
    { id: 'resto', label: 'Soirée resto', xp: 1000 },
  ],
}

const said = (wordId: string, ts: string, ok = true) =>
  ev('word_said', ts, { themeId: TRAVEL, wordId, ok })
const reviewed = (wordId: string, ts: string, ok: boolean) =>
  ev('word_reviewed', ts, { themeId: TRAVEL, wordId, ok })
/** Une activité quelconque un jour donné, à midi. */
const activeOn = (day: string) =>
  ev('challenge_completed', `${day}T12:00:00+01:00`, { themeId: TRAVEL })

describe('XP et anti-farming', () => {
  it('rejouer le même mot dix fois le même jour rapporte 3 XP une seule fois', () => {
    const events = Array.from({ length: 10 }, (_, i) => said('w0', `2026-12-20T10:0${i}:00+01:00`))
    const state = computeState(events, profile, catalog, '2026-12-20')
    expect(state.xp).toEqual({ total: 3, today: 3 })
  })

  it('le même mot rapporte de nouveau le lendemain', () => {
    const events = [
      said('w0', '2026-12-19T10:00:00+01:00'),
      said('w0', '2026-12-20T10:00:00+01:00'),
    ]
    expect(computeState(events, profile, catalog, '2026-12-20').xp).toEqual({ total: 6, today: 3 })
  })

  it('un mot raté ne rapporte rien', () => {
    const state = computeState(
      [said('w0', '2026-12-20T10:00:00+01:00', false)],
      profile,
      catalog,
      '2026-12-20',
    )
    expect(state.xp.total).toBe(0)
  })

  it('5 mots dits dans la journée rapportent 10 XP de bonus, une fois', () => {
    const events = travelWords.slice(0, 7).map((w, i) => said(w.id, `2026-12-20T10:0${i}:00+01:00`))
    expect(computeState(events, profile, catalog, '2026-12-20').xp.total).toBe(7 * 3 + 10)
  })

  it('applique chaque gain une fois par clé et par jour', () => {
    const ts = '2026-12-20T10:00:00+01:00'
    const twice = <T extends EventType>(type: T, payload: PayloadByType[T]) => [
      ev(type, ts, payload),
      ev(type, ts, payload),
    ]
    const events = [
      ...twice('quiz_answered', { themeId: TRAVEL, quizId: 'q', questionId: 'a', ok: true }),
      ...twice('quiz_answered', { themeId: TRAVEL, quizId: 'q', questionId: 'b', ok: false }),
      ...twice('quiz_completed', { themeId: TRAVEL, quizId: 'q', correct: 1, total: 2 }),
      ...twice('dialogue_completed', { themeId: TRAVEL, dialogueId: 'd' }),
      ...twice('scene_played', { themeId: TRAVEL, dialogueId: 'd' }),
      ...twice('challenge_completed', { themeId: TRAVEL }),
      ...twice('session_completed', {}),
    ]
    expect(computeState(events, profile, catalog, '2026-12-20').xp.total).toBe(
      5 + 10 + 20 + 25 + 30,
    )
  })

  it("un même événement reçu deux fois (même id) ne compte qu'une fois", () => {
    const quiz = ev('quiz_answered', '2026-12-20T10:00:00+01:00', {
      themeId: TRAVEL,
      quizId: 'q',
      questionId: 'a',
      ok: true,
    })
    const state = computeState([quiz, { ...quiz }], profile, catalog, '2026-12-20')
    expect(state.xp.total).toBe(5)
  })

  it('compte un événement de 23 h 30 dans le jour du fuseau du profil', () => {
    const late = said('w0', '2026-12-20T23:30:00+01:00')
    expect(computeState([late], profile, catalog, '2026-12-20').xp.today).toBe(3)
    const seoul = { ...profile, timezone: 'Asia/Seoul' }
    expect(computeState([late], seoul, catalog, '2026-12-20').xp.today).toBe(0)
    expect(computeState([late], seoul, catalog, '2026-12-21').xp.today).toBe(3)
  })

  it('ignore les événements illisibles', () => {
    const broken = [
      { ...said('w0', 'pas une date') },
      { ...said('w1', '2026-12-20T10:00:00+01:00'), type: 'inconnu' } as unknown as GameEvent,
    ]
    expect(computeState(broken, profile, catalog, '2026-12-20').xp.total).toBe(0)
  })
})

describe('niveaux', () => {
  it('un niveau tous les 100 XP, titre accordé', () => {
    const events = Array.from({ length: 4 }, (_, i) => activeOn(`2026-12-${10 + i}`))
    const state = computeState(events, profile, catalog, '2026-12-20')
    expect(state.level).toEqual({ number: 2, title: 'Voyageuse', xpInLevel: 20, xpPerLevel: 100 })
  })

  it.each([
    [1, 'm', 'Touriste'],
    [2, 'neutre', 'Voyageur·se'],
    [3, 'f', 'Exploratrice'],
    [4, 'm', 'Aventurier'],
    [5, 'neutre', 'Globe-trotteur·se'],
    [6, 'f', 'Ambassadrice'],
    [7, 'm', 'Ambassadeur 2'],
    [8, 'neutre', 'Ambassadeur·rice 3'],
  ] as const)('niveau %i, genre %s : %s', (level, genre, title) => {
    expect(levelTitle(level, genre)).toBe(title)
  })
})

describe('série et joker', () => {
  // Semaine ISO du lundi 14 au dimanche 20 décembre 2026.
  it('compte les jours consécutifs', () => {
    const events = ['2026-12-18', '2026-12-19', '2026-12-20'].map(activeOn)
    const { streak } = computeState(events, profile, catalog, '2026-12-20')
    expect(streak).toEqual({
      current: 3,
      activeToday: true,
      jokerAvailable: true,
      jokerDays: [],
      activeDays: ['2026-12-18', '2026-12-19', '2026-12-20'],
    })
  })

  it("aujourd'hui sans activité ne casse pas la série", () => {
    const events = ['2026-12-18', '2026-12-19'].map(activeOn)
    const { streak } = computeState(events, profile, catalog, '2026-12-20')
    expect(streak.current).toBe(2)
    expect(streak.activeToday).toBe(false)
  })

  it('un jour manqué consomme le joker de la semaine', () => {
    const events = ['2026-12-15', '2026-12-16', '2026-12-18'].map(activeOn)
    const { streak } = computeState(events, profile, catalog, '2026-12-18')
    expect(streak).toEqual({
      current: 3,
      activeToday: true,
      jokerAvailable: false,
      jokerDays: ['2026-12-17'],
      activeDays: ['2026-12-15', '2026-12-16', '2026-12-18'],
    })
  })

  it('un deuxième jour manqué la même semaine casse la série', () => {
    const events = ['2026-12-14', '2026-12-16', '2026-12-18', '2026-12-19'].map(activeOn)
    const { streak } = computeState(events, profile, catalog, '2026-12-19')
    expect(streak.current).toBe(2)
    expect(streak.jokerAvailable).toBe(false)
    // Les jours joués de la série cassée restent connus
    expect(streak.activeDays).toEqual(['2026-12-14', '2026-12-16', '2026-12-18', '2026-12-19'])
  })

  it('deux jours manqués de part et d’autre d’un lundi utilisent deux jokers', () => {
    // Dimanche 13 (semaine précédente) et lundi 14 manqués.
    const events = ['2026-12-11', '2026-12-12', '2026-12-15'].map(activeOn)
    const { streak } = computeState(events, profile, catalog, '2026-12-15')
    expect(streak.current).toBe(3)
    expect(streak.jokerDays).toEqual(['2026-12-13', '2026-12-14'])
  })

  it('le joker ne sert pas avant la première activité', () => {
    const { streak } = computeState([activeOn('2026-12-17')], profile, catalog, '2026-12-17')
    expect(streak).toEqual({
      current: 1,
      activeToday: true,
      jokerAvailable: true,
      jokerDays: [],
      activeDays: ['2026-12-17'],
    })
  })

  it("passe le changement d'heure", () => {
    // Samedi 28, dimanche 29 (jour du passage à l'heure d'été) et lundi 30 mars 2026, à 0 h 30.
    const events = [
      said('w0', '2026-03-28T00:30:00+01:00'),
      said('w0', '2026-03-29T00:30:00+01:00'),
      said('w0', '2026-03-30T00:30:00+02:00'),
    ]
    const state = computeState(events, profile, catalog, '2026-03-30')
    expect(state.streak.current).toBe(3)
    expect(state.xp).toEqual({ total: 9, today: 3 })
  })
})

describe('Leitner', () => {
  const day = (d: number) => `2026-12-${String(d).padStart(2, '0')}T10:00:00+01:00`

  it('fait monter un mot de boîte en boîte avec les délais 0, 1, 3, 7, 14 puis 30', () => {
    const events = [said('w0', day(1))]
    const expectations: [number | 'acquired', number][] = [
      [2, 1],
      [3, 3],
      [4, 7],
      [5, 14],
      ['acquired', 30],
    ]
    let state = computeState(events, profile, catalog, '2026-12-01')
    expect(state.words[`${TRAVEL}/w0`]).toMatchObject({ box: 1, due: '2026-12-01' })
    // Révisions réussies à chaque échéance.
    let dueDay = new Date(Date.UTC(2026, 11, 1))
    for (const [box, delay] of expectations) {
      const iso = dueDay.toISOString().slice(0, 10)
      events.push(reviewed('w0', `${iso}T10:00:00+01:00`, true))
      state = computeState(events, profile, catalog, iso)
      const next = new Date(dueDay.getTime() + delay * 86_400_000)
      expect(state.words[`${TRAVEL}/w0`]).toMatchObject({
        box,
        lastSeen: iso,
        due: next.toISOString().slice(0, 10),
      })
      dueDay = next
    }
  })

  it('un échec renvoie en boîte 1', () => {
    const events = [
      said('w0', day(1)),
      reviewed('w0', day(1), true),
      reviewed('w0', day(2), true),
      reviewed('w0', day(5), false),
    ]
    const state = computeState(events, profile, catalog, '2026-12-05')
    expect(state.words[`${TRAVEL}/w0`]).toMatchObject({ box: 1, due: '2026-12-05' })
  })

  it('une réussite avant l’échéance ne fait pas monter le mot', () => {
    const events = [
      said('w0', day(1)),
      reviewed('w0', day(1), true), // boîte 2, due le 2
      reviewed('w0', day(1), true), // pas encore dû : reste en boîte 2
      reviewed('w0', day(1), true),
    ]
    const state = computeState(events, profile, catalog, '2026-12-01')
    expect(state.words[`${TRAVEL}/w0`]).toMatchObject({ box: 2, due: '2026-12-02' })
    expect(state.xp.total).toBe(3)
  })

  it('liste les révisions dues des thèmes actifs, les plus en retard d’abord', () => {
    const events = [
      said('w0', day(1)),
      said('w1', day(3)),
      said('w2', day(3)),
      reviewed('w2', day(3), true), // boîte 2, due le 4
      reviewed('w1', day(3), true),
      reviewed('w1', day(4), true), // boîte 3, due le 7
      ev('word_said', day(1), { themeId: 'sport', wordId: 'run', ok: true }), // thème inactif
    ]
    const state = computeState(events, profile, catalog, '2026-12-05')
    expect(state.dueReviews.map((w) => w.wordId)).toEqual(['w0', 'w2'])
  })
})

describe('missions du jour', () => {
  const sportFan = { ...profile, activeThemes: [TRAVEL, 'sport'] }

  it('tire 3 à 5 missions, toujours les mêmes pour un profil et un jour', () => {
    const first = drawMissions(sportFan, catalog, '2026-12-20')
    expect(first.length).toBeGreaterThanOrEqual(3)
    expect(first.length).toBeLessThanOrEqual(5)
    expect(drawMissions(sportFan, catalog, '2026-12-20')).toEqual(first)
    // L'ordre des thèmes actifs dans le profil ne change pas le tirage.
    const reordered = { ...sportFan, activeThemes: ['sport', TRAVEL] }
    expect(drawMissions(reordered, catalog, '2026-12-20')).toEqual(first)
  })

  it('change de tirage selon le jour et le profil', () => {
    const draws = new Set<string>()
    for (let d = 1; d <= 20; d++) {
      const day = `2026-12-${String(d).padStart(2, '0')}`
      draws.add(
        drawMissions(sportFan, catalog, day)
          .map((m) => m.key)
          .join(','),
      )
    }
    expect(draws.size).toBeGreaterThan(10)
    const other = { ...sportFan, id: 'autre-profil' }
    const ids = (p: ProfileLike) =>
      Array.from({ length: 10 }, (_, d) =>
        drawMissions(p, catalog, `2026-12-1${d}`)
          .map((m) => m.key)
          .join(','),
      ).join(';')
    expect(ids(other)).not.toBe(ids(sportFan))
  })

  it('sans thème du catalogue à bord, aucune mission : elles seraient infaisables', () => {
    expect(drawMissions({ ...profile, activeThemes: [] }, catalog, '2026-12-20')).toEqual([])
    expect(drawMissions({ ...profile, activeThemes: ['gone'] }, catalog, '2026-12-20')).toEqual([])
  })

  it('ne tire que parmi les missions génériques et celles des thèmes actifs', () => {
    for (let d = 1; d <= 28; d++) {
      const missions = drawMissions(profile, catalog, `2026-12-${String(d).padStart(2, '0')}`)
      expect(missions.every((m) => m.themeId === undefined || m.themeId === TRAVEL)).toBe(true)
    }
  })

  it('suit l’avancement du jour', () => {
    // Progression attendue de chaque mission possible, quel que soit le tirage du jour.
    const expected: Record<string, [number, boolean]> = {
      'say-5-words': [4, false],
      'say-10-words': [4, false],
      'review-5-words': [2, false],
      'finish-quiz': [0, false],
      'play-scene': [0, false],
      'earn-50-xp': [4 * 3 + 20, false],
      [`${TRAVEL}/travel-say-5-words`]: [4, false],
      [`${TRAVEL}/travel-check-in`]: [1, true],
    }
    const seen = new Set<string>()
    for (let d = 2; d <= 28; d++) {
      const day = `2026-12-${String(d).padStart(2, '0')}`
      const yesterday = `2026-12-${String(d - 1).padStart(2, '0')}`
      const events = [
        ...travelWords.slice(0, 3).map((w) => said(w.id, `${day}T10:00:00+01:00`)),
        said('w0', `${day}T10:05:00+01:00`), // même mot : compté une fois
        reviewed('w5', `${day}T10:10:00+01:00`, false), // une révision ratée compte comme révision
        reviewed('w6', `${day}T10:15:00+01:00`, true), // une révision réussie est aussi un mot dit
        said('w3', `${yesterday}T10:00:00+01:00`), // hier : ne compte pas
        ev('dialogue_completed', `${day}T11:00:00+01:00`, {
          themeId: TRAVEL,
          dialogueId: 'seoul-check-in',
        }),
      ]
      for (const mission of computeState(events, profile, catalog, day).missions) {
        const [progress, done] = expected[mission.id]!
        expect({ day, id: mission.id, progress: mission.progress, done: mission.done }).toEqual({
          day,
          id: mission.id,
          progress,
          done,
        })
        seen.add(mission.id)
      }
    }
    expect(seen.size).toBe(Object.keys(expected).length)
  })
})

describe('catalogue réel', () => {
  it('accepte les thèmes du dépôt tels que le loader les rend', () => {
    const everything = { ...profile, activeThemes: themes.map((t) => t.id) }
    const events = [said('hello', '2026-12-20T10:00:00+01:00')]
    const state = computeState(events, everything, themes, '2026-12-20')
    expect(state.xp.total).toBe(3)
    expect(state.dueReviews.map((w) => w.wordId)).toEqual(['hello'])
    expect(state.missions.length).toBeGreaterThanOrEqual(3)
  })
})

describe('niveaux des thèmes', () => {
  // Le thème de voyage gagne un niveau intermédiaire : deux mots et sa propre mission
  const leveled: Catalog = [
    {
      id: TRAVEL,
      levels: {
        beginner: catalog[0]!.levels.beginner!,
        intermediate: {
          words: [{ id: 'i0' }, { id: 'i1' }],
          missions: [
            { id: 'travel-int', label: 'Mission intermédiaire', type: 'words_said', target: 2 },
          ],
        },
      },
    },
  ]
  const missionIds = (p: ProfileLike) =>
    Array.from({ length: 30 }, (_, d) =>
      drawMissions(p, leveled, `2026-11-${String(d + 1).padStart(2, '0')}`).map((m) => m.key),
    ).flat()

  it('tire les missions du niveau joué pour chaque thème', () => {
    const beginner = missionIds(profile)
    expect(beginner).toContain(`${TRAVEL}/travel-say-5-words`)
    expect(beginner).not.toContain(`${TRAVEL}/travel-int`)
    const intermediate = missionIds({ ...profile, level: 'intermediate' })
    expect(intermediate).toContain(`${TRAVEL}/travel-int`)
    expect(intermediate).not.toContain(`${TRAVEL}/travel-say-5-words`)
    expect(missionIds({ ...profile, themeLevels: { [TRAVEL]: 'intermediate' } })).toContain(
      `${TRAVEL}/travel-int`,
    )
  })

  it('révise les mots de tous les niveaux', () => {
    const events = [
      said('w0', '2026-12-18T10:00:00+01:00'),
      said('i0', '2026-12-18T10:00:00+01:00'),
    ]
    const state = computeState(events, profile, leveled, '2026-12-20')
    expect(state.dueReviews.map((w) => w.wordId).sort()).toEqual(['i0', 'w0'])
  })

  it('donne « thème complet » quand tous les mots d’un niveau sont dits', () => {
    const events = [
      said('i0', '2026-12-18T10:00:00+01:00'),
      said('i1', '2026-12-19T10:00:00+01:00'),
    ]
    const state = computeState(events, profile, leveled, '2026-12-20')
    expect(state.badges).toContainEqual({ id: 'theme-complete', on: '2026-12-19' })
  })
})

describe('badges et récompenses', () => {
  it('date chaque tampon au jour où il est obtenu', () => {
    const events = [
      said('w0', '2026-12-14T10:00:00+01:00'),
      ...travelWords.slice(1, 10).map((w) => said(w.id, '2026-12-15T10:00:00+01:00')),
      ...travelWords.slice(10).map((w) => said(w.id, '2026-12-16T10:00:00+01:00')),
      ev('quiz_completed', '2026-12-16T11:00:00+01:00', {
        themeId: TRAVEL,
        quizId: 'q',
        correct: 4,
        total: 4,
      }),
      ev('scene_played', '2026-12-17T11:00:00+01:00', {
        themeId: TRAVEL,
        dialogueId: 'seoul-check-in',
      }),
    ]
    const state = computeState(events, profile, catalog, '2026-12-17')
    expect(state.badges).toEqual([
      { id: 'first-word', on: '2026-12-14' },
      { id: 'words-10', on: '2026-12-15' },
      { id: 'theme-complete', on: '2026-12-16' },
      { id: 'quiz-perfect', on: '2026-12-16' },
      { id: 'streak-3', on: '2026-12-16' },
      { id: 'check-in', on: '2026-12-17' },
    ])
  })

  it('un quiz avec une faute ne donne pas le tampon sans faute', () => {
    const quiz = ev('quiz_completed', '2026-12-16T11:00:00+01:00', {
      themeId: TRAVEL,
      quizId: 'q',
      correct: 3,
      total: 4,
    })
    expect(computeState([quiz], profile, catalog, '2026-12-16').badges).toEqual([])
  })

  it('débloque une récompense au seuil et note sa réclamation', () => {
    const events = [
      activeOn('2026-12-18'),
      ev('reward_claimed', '2026-12-19T09:00:00+01:00', { rewardId: 'glace' }),
    ]
    const state = computeState(events, profile, catalog, '2026-12-20')
    expect(state.rewards).toEqual([
      {
        id: 'glace',
        label: 'Une glace',
        xp: 30,
        unlockedOn: '2026-12-18',
        claimedOn: '2026-12-19',
      },
      { id: 'resto', label: 'Soirée resto', xp: 1000, unlockedOn: null, claimedOn: null },
    ])
  })

  it('pose les tampons de 500 et 1000 XP', () => {
    const events = Array.from({ length: 40 }, (_, i) =>
      ev('challenge_completed', '2026-12-20T10:00:00+01:00', { themeId: `theme-${i}` }),
    )
    const state = computeState(events, profile, catalog, '2026-12-20')
    expect(state.xp.total).toBe(1200)
    expect(state.badges.map((b) => b.id)).toEqual(['xp-500', 'xp-1000'])
    expect(state.rewards[1]?.unlockedOn).toBe('2026-12-20')
  })
})

/** Un journal réaliste de `size` événements sur un an, dans le désordre. */
function bigJournal(size: number): GameEvent[] {
  const random = seededRandom('journal')
  const types: EventType[] = [
    'word_said',
    'word_reviewed',
    'quiz_answered',
    'quiz_completed',
    'scene_played',
  ]
  const start = Date.parse('2026-01-01T08:00:00+01:00')
  const events: GameEvent[] = []
  for (let i = 0; i < size; i++) {
    const ts = new Date(start + Math.floor(random() * 365 * 86_400_000)).toISOString()
    const wordId = `w${Math.floor(random() * 12)}`
    const ok = random() > 0.2
    const type = types[Math.floor(random() * types.length)]!
    const payload =
      type === 'word_said' || type === 'word_reviewed'
        ? { themeId: TRAVEL, wordId, ok }
        : type === 'quiz_answered'
          ? { themeId: TRAVEL, quizId: 'q', questionId: wordId, ok }
          : type === 'quiz_completed'
            ? { themeId: TRAVEL, quizId: 'q', correct: 4, total: 5 }
            : { themeId: TRAVEL, dialogueId: 'seoul-check-in' }
    events.push(ev(type, ts, payload as never))
  }
  return events
}

describe('déterminisme et performance', () => {
  it('le même journal donne toujours le même état, quel que soit l’ordre d’arrivée', () => {
    const events = bigJournal(2000)
    const reference = computeState(events, profile, catalog, '2026-12-31')
    const random = seededRandom('melange')
    for (let round = 0; round < 3; round++) {
      const shuffled = [...events]
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1))
        ;[shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!]
      }
      expect(computeState(shuffled, profile, catalog, '2026-12-31')).toEqual(reference)
    }
    expect(computeState([...events].reverse(), profile, catalog, '2026-12-31')).toEqual(reference)
  })

  it('garde l’ordre des instants malgré une horloge déréglée, et départage les simultanés', () => {
    const at = '2026-12-20T10:00:00.000+01:00'
    const mark = (id: string, type: 'notebook_added' | 'notebook_removed', ts: string) => ({
      ...ev(type, ts, { themeId: TRAVEL, wordId: 'w1' }),
      id,
    })
    // Au même instant, l'identifiant tranche : retiré en dernier
    const marks = [mark('b', 'notebook_removed', at), mark('a', 'notebook_added', at)]
    const events = [...bigJournal(200), ...marks]
    const expected = computeState(events, profile, catalog, '2026-12-31')
    expect(expected.notebook).toEqual([])
    // Des instants trop écartés pour le tri par nombres : l'autre tri rend le même ordre
    const wild = ['0001-01-01T00:00:00.000Z', '9999-12-31T00:00:00.000Z'].map((ts) =>
      ev('reward_claimed', ts, { rewardId: 'inconnue' }),
    )
    expect(computeState([...events, ...wild], profile, catalog, '2026-12-31')).toEqual(expected)
  })

  it('recalcule 10 000 événements en moins de 100 ms', () => {
    const events = bigJournal(10_000)
    computeState(events, profile, catalog, '2026-12-31') // préchauffage
    const runs: number[] = []
    for (let i = 0; i < 5; i++) {
      const start = performance.now()
      computeState(events, profile, catalog, '2026-12-31')
      runs.push(performance.now() - start)
    }
    const median = [...runs].sort((a, b) => a - b)[2]!
    console.info(`computeState, 10 000 événements : ${median.toFixed(1)} ms (médiane de 5)`)
    expect(median).toBeLessThan(100)
  })
})

describe('Réponse donnée au quiz (« Je donne ma langue au chat »)', () => {
  const TODAY = '2026-12-20'
  const at = (hour: number, day = TODAY) => `${day}T${hour}:00:00+01:00`
  const givenUp = (wordId: string, ts: string) =>
    ev('quiz_answered', ts, {
      themeId: TRAVEL,
      quizId: 'listening-reverse',
      questionId: wordId,
      ok: false,
      givenUp: true,
    })
  const compute = (...events: GameEvent[]) => computeState(events, profile, catalog, TODAY)

  it('un mot jamais dit est à revoir le jour même, sans passer pour dit', () => {
    const state = compute(givenUp('w0', at(10)))
    expect(state.words[`${TRAVEL}/w0`]).toMatchObject({ box: 1, due: TODAY, unsaid: true })
    expect(state.dueReviews.map((w) => w.wordId)).toEqual(['w0'])
    expect(state.xp.total).toBe(0)
    expect(state.badges).toEqual([])
    expect(state.missions.every((m) => m.progress === 0)).toBe(true)
  })

  it('un mot connu retombe en boîte 1, et reste un mot dit', () => {
    const state = compute(
      said('w0', at(10, '2026-12-10')),
      reviewed('w0', at(10, '2026-12-11'), true),
      reviewed('w0', at(10, '2026-12-15'), true),
      givenUp('w0', at(10)),
    )
    expect(state.words[`${TRAVEL}/w0`]).toMatchObject({ box: 1, due: TODAY })
    expect(state.words[`${TRAVEL}/w0`]).not.toHaveProperty('unsaid')
  })

  it('le dire ensuite en fait un mot dit, encore à revoir', () => {
    const word = compute(givenUp('w0', at(10)), said('w0', at(11))).words[`${TRAVEL}/w0`]
    expect(word).toEqual({
      themeId: TRAVEL,
      wordId: 'w0',
      box: 1,
      lastSeen: TODAY,
      due: TODAY,
    })
  })

  it('une réponse fausse, sans abandon, ne touche pas aux révisions', () => {
    const wrong = ev('quiz_answered', at(10), {
      themeId: TRAVEL,
      quizId: 'listening-reverse',
      questionId: 'w0',
      ok: false,
    })
    expect(compute(wrong).words).toEqual({})
  })
})
