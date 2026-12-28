// Gains d'XP et records des activités bonus (docs/architecture.md, « Gamification »).
import { describe, expect, it } from 'vitest'

import type { EventType, GameEvent, PayloadByType } from '../../events'
import type { Catalog, ProfileLike } from '../catalog'
import { computeState } from '../computeState'

let counter = 0
function ev<T extends EventType>(type: T, ts: string, payload: PayloadByType[T]): GameEvent {
  counter++
  return { id: `bonus-${String(counter).padStart(6, '0')}`, ts, type, payload } as GameEvent
}

const D4 = 'diablo4-coop'
const catalog: Catalog = [
  {
    id: D4,
    levels: {
      beginner: { words: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => ({ id })), missions: [] },
    },
  },
]
const profile: ProfileLike = {
  id: 'profil-test',
  timezone: 'Europe/Paris',
  genre: 'neutre',
  activeThemes: [D4],
  rewards: [],
}
const at = (day: string, time = '12:00') => `${day}T${time}:00+01:00`
const state = (events: GameEvent[], today = '2026-12-20') =>
  computeState(events, profile, catalog, today)

describe('phrase la plus rapide', () => {
  const sprint = (wordId: string, ms: number, ts: string) =>
    ev('sprint_said', ts, { themeId: D4, wordId, ms })

  it('garde le meilleur temps de chaque phrase, avec son jour', () => {
    const s = state([
      sprint('a', 2000, at('2026-12-19')),
      sprint('a', 1500, at('2026-12-20', '10:00')),
      sprint('a', 1800, at('2026-12-20', '11:00')),
      sprint('b', 900, at('2026-12-20')),
    ])
    expect(s.bonus.sprintRecords).toEqual({
      [`${D4}/a`]: { ms: 1500, on: '2026-12-20' },
      [`${D4}/b`]: { ms: 900, on: '2026-12-20' },
    })
  })

  it('un record battu rapporte 5 XP, une fois par phrase et par jour ; un premier temps rien', () => {
    const s = state([
      sprint('a', 2000, at('2026-12-20', '10:00')),
      sprint('a', 1500, at('2026-12-20', '10:01')),
      sprint('a', 1000, at('2026-12-20', '10:02')),
    ])
    expect(s.xp.total).toBe(5)
    expect(s.bonus.sprintRecords[`${D4}/a`]!.ms).toBe(1000)
  })

  it("la phrase d'exemple a son propre record : l'ancien, sur l'expression seule, est gardé", () => {
    const sentence = (ms: number, ts: string) =>
      ev('sprint_said', ts, { themeId: D4, wordId: 'a', ms, sentence: true })
    const s = state([
      sprint('a', 2000, at('2026-12-18')),
      sprint('a', 1500, at('2026-12-19')),
      sentence(4000, at('2026-12-20', '10:00')),
      sentence(3000, at('2026-12-20', '10:01')),
    ])
    expect(s.bonus.sprintRecords).toEqual({
      [`${D4}/a`]: { ms: 1500, on: '2026-12-19' },
      [`${D4}/a/sentence`]: { ms: 3000, on: '2026-12-20' },
    })
    expect(s.xp.total).toBe(10)
  })

  it('ignore une mesure pas crédible', () => {
    const s = state([sprint('a', 2000, at('2026-12-19')), sprint('a', 50, at('2026-12-20'))])
    expect(s.bonus.sprintRecords[`${D4}/a`]!.ms).toBe(2000)
    expect(s.xp.total).toBe(0)
  })

  it('une série terminée rapporte 15 XP, une fois par thème et par jour', () => {
    const done = (ts: string) => ev('sprint_completed', ts, { themeId: D4 })
    expect(state([done(at('2026-12-20', '10:00')), done(at('2026-12-20', '11:00'))]).xp.total).toBe(
      15,
    )
  })
})

describe('shadowing', () => {
  it('une phrase réussie rapporte 5 XP, une fois par phrase et par jour', () => {
    const shadow = (wordId: string, ok: boolean, time: string) =>
      ev('shadowing_completed', at('2026-12-20', time), { themeId: D4, wordId, ok })
    const s = state([
      shadow('a', false, '10:00'),
      shadow('a', true, '10:01'),
      shadow('a', true, '10:02'),
      shadow('b', true, '10:03'),
    ])
    expect(s.xp.total).toBe(10)
  })
})

describe('mission canapé', () => {
  const couch = (heard: string[], ts: string, themeId = D4) =>
    ev('couch_completed', ts, { themeId, heard })

  it('chaque phrase entendue rapporte 10 XP', () => {
    expect(state([couch(['a', 'b', 'c'], at('2026-12-20'))]).xp.total).toBe(30)
  })

  it('ne compte qu’une fois par jour et par thème : la première mission de la journée', () => {
    const s = state([
      couch(['a'], at('2026-12-20', '10:00')),
      couch(['a', 'b', 'c', 'd', 'e'], at('2026-12-20', '20:00')),
    ])
    expect(s.xp.total).toBe(10)
    expect(s.bonus.couchDoneToday).toEqual([D4])
  })

  it('compte de nouveau le lendemain', () => {
    const s = state([couch(['a'], at('2026-12-19')), couch(['a'], at('2026-12-20'))])
    expect(s.xp).toEqual({ total: 20, today: 10 })
  })

  it('plafonne à 5 phrases, sans doublon ni mot étranger au thème', () => {
    expect(state([couch(['a', 'a', 'zzz', 'b'], at('2026-12-20'))]).xp.total).toBe(20)
    expect(state([couch(['a', 'b', 'c', 'd', 'e', 'f', 'g'], at('2026-12-20'))]).xp.total).toBe(50)
  })

  it('ignore ce qui n’est pas un identifiant, même pour un thème hors catalogue', () => {
    const odd = ['a', 1, null] as unknown as string[]
    expect(state([couch(odd, at('2026-12-20'))]).xp.total).toBe(10)
    expect(state([couch(odd, at('2026-12-20'), 'retire')]).xp.total).toBe(10)
  })

  it('n’est pas « faite aujourd’hui » quand elle date d’hier', () => {
    expect(state([couch(['a'], at('2026-12-19'))]).bonus.couchDoneToday).toEqual([])
  })
})

describe('chaîne, chat et quête', () => {
  it('une chaîne ou un chat terminé rapporte 20 XP, une fois par activité et par jour', () => {
    const s = state([
      ev('chain_completed', at('2026-12-20', '10:00'), { themeId: D4, chainId: 'c1' }),
      ev('chain_completed', at('2026-12-20', '10:05'), { themeId: D4, chainId: 'c1' }),
      ev('chat_completed', at('2026-12-20', '10:10'), { themeId: D4, chatId: 'raid' }),
      ev('chat_completed', at('2026-12-20', '10:15'), {
        themeId: D4,
        chatId: 'raid',
        selfAssessed: true,
      }),
    ])
    expect(s.xp.total).toBe(40)
  })

  it('une quête rapporte 25 XP par jour, et 10 XP par fin découverte la première fois', () => {
    const quest = (endingId: string, ts: string) =>
      ev('quest_completed', ts, { themeId: D4, dialogueId: 'village-cellar', endingId })
    const s = state([
      quest('win-end', at('2026-12-19')),
      quest('win-end', at('2026-12-20', '10:00')),
      quest('run-end', at('2026-12-20', '10:05')),
      quest('win-end', at('2026-12-20', '10:10')),
    ])
    // 19 : 25 + 10 ; 20 : 25 + 10 (run-end), win-end déjà connue.
    expect(s.xp).toEqual({ total: 70, today: 35 })
    expect(s.bonus.questEndings).toEqual({ [`${D4}/village-cellar`]: ['win-end', 'run-end'] })
  })

  it('une quête sans fin lisible ne découvre rien', () => {
    const broken = ev('quest_completed', at('2026-12-20'), {
      themeId: D4,
      dialogueId: 'village-cellar',
    } as unknown as PayloadByType['quest_completed'])
    const s = state([broken])
    expect(s.xp.total).toBe(25)
    expect(s.bonus.questEndings).toEqual({})
  })

  it('une activité bonus compte pour la série', () => {
    const s = state([ev('chat_completed', at('2026-12-20'), { themeId: D4, chatId: 'raid' })])
    expect(s.streak).toMatchObject({ current: 1, activeToday: true })
  })
})
