import { describe, expect, it } from 'vitest'

import { MIN_SPEECH_MS, rms, SILENCE_MS, SpeechEndpoint } from '../endpoint'

const STEP = 50

/** Donne `levels` toutes les 50 ms ; rend les événements avec leur instant. */
function run(endpoint: SpeechEndpoint, levels: number[], from = 0) {
  const events: [string, number][] = []
  levels.forEach((level, i) => {
    const event = endpoint.feed(level, from + i * STEP)
    if (event) events.push([event, from + i * STEP])
  })
  return events
}

const repeat = (level: number, ms: number) => Array<number>(ms / STEP).fill(level)

describe('fin de parole', () => {
  it('parole puis une seconde de silence : la fin tombe une seconde après la parole', () => {
    const levels = [...repeat(0.002, 500), ...repeat(0.2, 1500), ...repeat(0.002, 1500)]
    const events = run(new SpeechEndpoint(), levels)
    expect(events.map(([name]) => name)).toEqual(['speechstart', 'speechend'])
    const lastSpeech = 500 + 1500 - STEP
    expect(events[1]![1]).toBe(lastSpeech + SILENCE_MS)
  })

  it('un claquement bref ne compte pas comme parole', () => {
    const levels = [...repeat(0.002, 500), 0.5, 0.5, ...repeat(0.002, 2000)]
    expect(MIN_SPEECH_MS).toBeGreaterThan(STEP * 2)
    expect(run(new SpeechEndpoint(), levels)).toEqual([])
  })

  it('une pause courte au milieu de la phrase ne coupe pas', () => {
    const levels = [
      ...repeat(0.002, 300),
      ...repeat(0.2, 600),
      ...repeat(0.002, 600),
      ...repeat(0.2, 600),
      ...repeat(0.002, 1500),
    ]
    const events = run(new SpeechEndpoint(), levels)
    expect(events.map(([name]) => name)).toEqual(['speechstart', 'speechend'])
    expect(events[1]![1]).toBeGreaterThan(300 + 600 + 600 + 600)
  })

  it('un bruit de fond constant relève le seuil : il ne passe pas pour de la parole', () => {
    const endpoint = new SpeechEndpoint()
    expect(run(endpoint, repeat(0.03, 2000))).toEqual([])
    expect(endpoint.threshold).toBeGreaterThan(0.03)
    // Une voix nettement au-dessus du bruit est entendue
    expect(run(endpoint, repeat(0.3, 500), 2000).map(([name]) => name)).toEqual(['speechstart'])
  })

  it('ne signale la fin qu’une fois', () => {
    const endpoint = new SpeechEndpoint()
    run(endpoint, [...repeat(0.2, 500), ...repeat(0, 1500)])
    expect(run(endpoint, [...repeat(0.2, 500), ...repeat(0, 1500)], 2000)).toEqual([])
  })
})

describe('niveau efficace', () => {
  it('calcule la racine de la moyenne des carrés', () => {
    expect(rms([])).toBe(0)
    expect(rms([0.5, -0.5, 0.5, -0.5])).toBeCloseTo(0.5)
  })
})
