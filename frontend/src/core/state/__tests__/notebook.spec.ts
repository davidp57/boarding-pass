import { describe, expect, it } from 'vitest'

import type { GameEvent } from '../../events'
import type { ProfileLike } from '../catalog'
import { computeState } from '../computeState'

const TODAY = '2026-12-20'
const profile: ProfileLike = {
  id: 'p',
  timezone: 'Europe/Paris',
  genre: 'neutre',
  activeThemes: [],
  rewards: [],
}

const star = (id: string, type: 'added' | 'removed', time: string, wordId = 'dico-house') =>
  ({
    id,
    ts: time.includes('T') ? time : `${TODAY}T${time}+01:00`,
    type: `notebook_${type}`,
    payload: { themeId: 'dictionary', wordId },
  }) as GameEvent

const state = (events: GameEvent[]) => computeState(events, profile, [], TODAY)
const notebook = (events: GameEvent[]) => state(events).notebook

/** Tous les ordres d'arrivée possibles. */
function orders<T>(items: T[]): T[][] {
  if (items.length < 2) return [items]
  return items.flatMap((item, i) =>
    orders([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]),
  )
}

describe('carnet', () => {
  it('ajout, retrait et nouvel ajout croisés : même carnet dans tous les ordres d’arrivée', () => {
    // Deux appareils : a… et b…
    const journal = [
      star('a1', 'added', '10:00:00'),
      star('b1', 'removed', '10:01:00'),
      star('a2', 'added', '10:02:00'),
      star('b2', 'added', '10:03:00', 'dico-month'),
      star('a3', 'removed', '10:04:00', 'dico-month'),
    ]
    for (const events of orders(journal))
      expect(notebook(events)).toEqual(['dictionary/dico-house'])
    for (const events of orders(journal.slice(0, 2))) expect(notebook(events)).toEqual([])
  })

  it('suit l’instant, pas l’heure affichée de chaque fuseau', () => {
    // 11:30 à Paris précède 11:00 à Londres, soit midi à Paris
    const added = star('b', 'added', `${TODAY}T11:30:00+01:00`)
    const removed = star('a', 'removed', `${TODAY}T11:00:00+00:00`)
    for (const events of orders([added, removed])) expect(notebook(events)).toEqual([])
  })

  it('au même instant, l’identifiant départage', () => {
    const events = [star('1', 'added', '10:00:00'), star('2', 'removed', '10:00:00')]
    for (const order of orders(events)) expect(notebook(order)).toEqual([])
  })

  it('range du dernier ajouté au plus ancien ; un mot remis repasse en tête', () => {
    const events = [
      star('1', 'added', '10:00:00', 'one'),
      star('2', 'added', '10:01:00', 'two'),
      star('3', 'added', '10:02:00', 'one'),
    ]
    // Déjà là, `one` ne bouge pas
    expect(notebook(events)).toEqual(['dictionary/two', 'dictionary/one'])
    const again = [star('4', 'removed', '10:03:00', 'one'), star('5', 'added', '10:04:00', 'one')]
    expect(notebook([...events, ...again])).toEqual(['dictionary/one', 'dictionary/two'])
  })

  it('ne rapporte rien : ni XP, ni série, ni tampon, ni mission, ni révision', () => {
    const { notebook: _, ...rest } = state([
      star('1', 'added', '10:00:00'),
      star('2', 'removed', '10:01:00'),
      star('3', 'added', `2026-12-19T10:00:00+01:00`),
    ])
    const { notebook: __, ...empty } = state([])
    expect(rest).toEqual(empty)
  })
})
