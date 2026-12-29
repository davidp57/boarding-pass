import { describe, expect, it } from 'vitest'

import type { EventType, GameEvent, PayloadByType } from '../events'
import { computeState } from '../state'
import {
  dueWords,
  nextActivity,
  themeProgress,
  wordsToSay,
  type ProgressTheme,
} from '../theme-progress'

const TODAY = '2026-12-20'
const T = 'trip'

const theme: ProgressTheme = {
  id: T,
  words: [{ id: 'hello' }, { id: 'please' }, { id: 'room' }],
  dialogues: [
    { id: 'desk', lines: [{ en: 'A [room], please.' }] },
    { id: 'choice', lines: [{ en: 'Hello.' }] },
    {
      id: 'story',
      kind: 'quest',
      lines: [
        { en: 'Go left.', ending: 'left' },
        { en: 'Go right.', ending: 'right' },
      ],
    },
  ],
  chats: [{ id: 'raid' }],
  chains: [{ id: 'small-talk' }],
}

let counter = 0
/** Événements datés à la suite, une seconde d'écart. */
function ev<K extends EventType>(type: K, payload: PayloadByType[K]): GameEvent {
  counter += 1
  const ts = new Date(Date.UTC(2026, 11, 19, 10, 0, counter)).toISOString()
  return { id: `ev-${counter}`, ts, type, payload } as GameEvent
}

/** Mots dits, à revoir plus tard sauf ceux donnés dans `due`. */
function said(ids: string[], due: Record<string, string> = {}) {
  return Object.fromEntries(ids.map((id) => [`${T}/${id}`, { due: due[id] ?? '2026-12-30' }]))
}

const ALL = ['hello', 'please', 'room']
const quiz = (quizId: string, questionId = 'hello', correct = 4) => [
  ev('quiz_answered', { themeId: T, quizId, questionId, ok: true }),
  ev('quiz_completed', { themeId: T, quizId, correct, total: 5 }),
]
const played = (dialogueId: string) =>
  ev('scene_played', { themeId: T, dialogueId, score: 1, turns: 1 } as never)

const advice = (words: ReturnType<typeof said>, events: GameEvent[] = []) =>
  nextActivity(theme, themeProgress(theme, words, events), words, TODAY)

describe('nextActivity', () => {
  it('compte neuf : les mots', () => {
    expect(advice({})).toEqual({ kind: 'words' })
  })

  it('mots commencés : encore les mots, même si le quiz est fait', () => {
    expect(advice(said(['hello']), quiz('listening'))).toEqual({ kind: 'words' })
  })

  it('mots finis : le quiz, puis le quiz inversé', () => {
    expect(advice(said(ALL))).toEqual({ kind: 'quiz' })
    expect(advice(said(ALL), quiz('listening'))).toEqual({ kind: 'quiz-reverse' })
  })

  it('puis chaque dialogue : les trous, la scène, sans trous quand il n’y en a pas', () => {
    const events = [...quiz('listening'), ...quiz('listening-reverse')]
    expect(advice(said(ALL), events)).toEqual({ kind: 'gaps', dialogueId: 'desk' })
    events.push(ev('dialogue_completed', { themeId: T, dialogueId: 'desk' } as never))
    expect(advice(said(ALL), events)).toEqual({ kind: 'scene', dialogueId: 'desk' })
    events.push(played('desk'))
    expect(advice(said(ALL), events)).toEqual({ kind: 'scene', dialogueId: 'choice' })
  })

  it('tout est fait : les révisions dues, sinon rien, et jamais une quête', () => {
    const events = [
      ...quiz('listening'),
      ...quiz('listening-reverse'),
      played('desk'),
      played('choice'),
    ]
    expect(advice(said(ALL, { room: TODAY }), events)).toEqual({ kind: 'review' })
    expect(advice(said(ALL), events)).toEqual({ kind: 'done' })
  })
})

describe('themeProgress', () => {
  it('compte neuf : tout est nouveau', () => {
    const p = themeProgress(theme, {}, [])
    expect(p.words).toEqual({ status: 'new', count: { done: 0, total: 3 } })
    expect(p.quiz).toEqual({ status: 'new' })
    expect(p.dialogues.desk).toMatchObject({ status: 'new', gapsDone: false, sceneDone: false })
    expect(p.quests.story).toEqual({ status: 'new', count: { done: 0, total: 2 } })
    expect(p.dialogues.story).toBeUndefined()
  })

  it('compte les mots de ce niveau seulement', () => {
    const p = themeProgress(theme, said(['hello', 'other-level']), [])
    expect(p.words).toEqual({ status: 'started', count: { done: 1, total: 3 } })
  })

  it('garde le meilleur score d’un quiz, quel que soit l’ordre du journal', () => {
    const events = [...quiz('listening', 'hello', 5), ...quiz('listening', 'room', 2)].reverse()
    expect(themeProgress(theme, {}, events).quiz).toEqual({
      status: 'done',
      count: { done: 5, total: 5 },
    })
  })

  it('un quiz fait à un autre niveau, ou dans un autre thème, ne compte pas', () => {
    const elsewhere = quiz('listening').map(
      (e) => ({ ...e, payload: { ...e.payload, themeId: 'other' } }) as GameEvent,
    )
    const events = [...quiz('listening', 'other-level'), ...elsewhere]
    expect(themeProgress(theme, {}, events).quiz).toEqual({ status: 'new' })
  })

  it('le quiz de 3 mots qui finit une séance ne fait pas passer le quiz pour fait', () => {
    const long = { ...theme, words: ['hello', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id })) }
    const [answered] = quiz('listening-reverse')
    const short = ev('quiz_completed', {
      themeId: T,
      quizId: 'listening-reverse',
      correct: 3,
      total: 3,
    })
    expect(themeProgress(long, {}, [answered!, short]).quizReverse).toEqual({ status: 'started' })
  })

  it('un quiz quitté en route est en cours', () => {
    expect(themeProgress(theme, {}, quiz('listening').slice(0, 1)).quiz.status).toBe('started')
  })

  it('compte chaque fin d’une quête une fois', () => {
    const end = (endingId: string) =>
      ev('quest_completed', { themeId: T, dialogueId: 'story', endingId } as never)
    const p = themeProgress(theme, {}, [end('left'), end('left')])
    expect(p.quests.story).toEqual({ status: 'started', count: { done: 1, total: 2 } })
  })

  it('relève les bonus', () => {
    const p = themeProgress(theme, {}, [
      ev('chat_completed', { themeId: T, chatId: 'raid' } as never),
      ev('chain_completed', { themeId: T, chainId: 'small-talk' } as never),
      ev('sprint_said', { themeId: T, wordId: 'hello' } as never),
      ev('shadowing_completed', { themeId: T, wordId: 'hello', ok: false } as never),
      ev('couch_completed', { themeId: T, heard: ['other-level'] } as never),
    ])
    expect(p.chats.raid!.status).toBe('done')
    expect(p.chains['small-talk']!.status).toBe('done')
    expect(p.speed.status).toBe('done')
    // Raté, ou à un autre niveau : pas encore fait ici
    expect(p.shadowing.status).toBe('new')
    expect(p.couch.status).toBe('new')
  })
})

describe('choix des mots', () => {
  it('les jamais dits d’abord, puis ceux dits il y a le plus longtemps, d’après le vrai journal', () => {
    const trip = { ...theme, words: ['a', 'b', 'c', 'd'].map((id) => ({ id })) }
    const catalog = [{ id: T, levels: { beginner: { words: trip.words, missions: [] } } }]
    const profile = { id: 'p', timezone: 'Europe/Paris', activeThemes: [T], rewards: [] }
    const events: GameEvent[] = []
    /** Joue une manche de deux mots, et rend ceux qui ont été tirés. */
    const round = () => {
      const { words } = computeState(events, profile as never, catalog as never, TODAY)
      const ids = wordsToSay(trip, words, events, 2).map((w) => w.id)
      events.push(...ids.map((wordId) => ev('word_said', { themeId: T, wordId, ok: true })))
      return ids
    }
    // Redire un mot connu le renvoie au bout de la file, le même jour aussi
    expect([round(), round(), round(), round()]).toEqual([
      ['a', 'b'],
      ['c', 'd'],
      ['a', 'b'],
      ['c', 'd'],
    ])
  })

  it('les mots à revoir, les plus en retard d’abord', () => {
    const words = said(ALL, { hello: TODAY, room: '2026-12-01' })
    expect(dueWords(theme, words, TODAY).map((w) => w.id)).toEqual(['room', 'hello'])
  })
})

describe('mot dont la réponse a été donnée', () => {
  const words = {
    ...said(['hello']),
    [`${T}/please`]: { due: TODAY, unsaid: true as const },
  }

  it('est à revoir, mais ne compte pas parmi les mots dits', () => {
    expect(themeProgress(theme, words, []).words.count).toEqual({ done: 1, total: 3 })
    expect(dueWords(theme, words, TODAY).map((w) => w.id)).toEqual(['please'])
    expect(wordsToSay(theme, words, []).map((w) => w.id)).toEqual(['please', 'room', 'hello'])
  })
})
