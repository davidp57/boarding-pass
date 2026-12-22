import { describe, expect, it } from 'vitest'

import { createCatalog } from '@/content/catalog'
import { everyLevel, getAllLevels, getThemeFile, themes, usesCallsign } from '@/content/themes'
import { loadDictionary } from '@/content/dictionary'
import { audioUrl, setAudioIndex, themeSpeechKeys, type AudioIndex } from '@/services/voice/audio'
import type { ThemeFile } from '@/core/levels'

import { pickChoice } from '../bonus'
import {
  CALLSIGN_MARKER,
  callsignsIn,
  FLIGHTS,
  fillCallsign,
  hasCallsign,
  hasChosenFlight,
  resolveFlight,
} from '../callsign'
import { matchUtterance, normalize, THRESHOLDS } from '../match'
import { splitExample, utterance } from '../sentence'

const PILOT = 'fighter-pilot'
const flight = (id: string) => FLIGHTS.find((f) => f.id === id)!
const others = (id: string) => FLIGHTS.filter((f) => f.id !== id)

/** Toutes les chaînes d'un contenu. */
function texts(node: unknown): string[] {
  if (typeof node === 'string') return [node]
  return node && typeof node === 'object' ? Object.values(node).flatMap(texts) : []
}

describe('patrouille choisie', () => {
  it('les dix patrouilles, dans l’ordre, Ninja par défaut', () => {
    expect(FLIGHTS.map((f) => f.name).join(' ')).toBe(
      'Archer Arctic Astro Nickel Nitro Ninja Pinder Bengal Blade Gordon',
    )
    expect(resolveFlight().id).toBe('ninja')
    expect(resolveFlight(null).id).toBe('ninja')
    expect(resolveFlight('archer').id).toBe('archer')
  })

  it('une patrouille retirée de la liste rend celle par défaut, et le choix se repropose', () => {
    expect(resolveFlight('retired').id).toBe('ninja')
    expect(hasChosenFlight({ callsign: 'retired' })).toBe(false)
    expect(hasChosenFlight({})).toBe(false)
    expect(hasChosenFlight({ callsign: null })).toBe(false)
    expect(hasChosenFlight({ callsign: 'blade' })).toBe(true)
  })

  it('remplit chaque marqueur, sans toucher à l’original', () => {
    const source = { a: '{callsign} one, {callsign} two', b: [{ c: '{callsign}', n: 1, z: null }] }
    expect(fillCallsign(source, flight('astro'))).toEqual({
      a: 'Astro one, Astro two',
      b: [{ c: 'Astro', n: 1, z: null }],
    })
    expect(source.b[0]!.c).toBe('{callsign}')
    expect(hasCallsign(source)).toBe(true)
    expect(hasCallsign({ a: ['x', 1, null] })).toBe(false)
  })
})

describe('catalogue', () => {
  it('sans indicatif donné, rien ne montre le marqueur', () => {
    expect(texts([themes, everyLevel]).filter((t) => t.includes('{callsign'))).toEqual([])
  })

  it('un thème sans marqueur est rendu tel quel, un thème rempli reste le même objet', () => {
    const plain = { id: 'plain', levels: {} } as unknown as ThemeFile
    const marked = { id: 'marked', title: 't', levels: { x: CALLSIGN_MARKER } }
    const catalog = createCatalog([plain, marked as unknown as ThemeFile])
    expect(catalog.getThemeFile('plain', { callsign: 'archer' })).toBe(plain)
    expect(catalog.usesCallsign('plain')).toBe(false)
    expect(catalog.usesCallsign('marked')).toBe(true)
    const archer = catalog.getThemeFile('marked', { callsign: 'archer' })
    expect(texts(archer)).toContain('Archer')
    expect(catalog.getThemeFile('marked', { callsign: 'archer' })).toBe(archer)
    expect(texts(catalog.getThemeFile('marked', {}))).toContain('Ninja')
  })
})

describe.each(FLIGHTS.map((f) => [f.name, f] as const))('Pilote de chasse, %s', (name, mine) => {
  const choice = { callsign: mine.id }
  const file = getThemeFile(PILOT, choice)!
  const words = getAllLevels(PILOT, choice)!.words
  const spoken = themeSpeechKeys(file)
  const radio = spoken.filter((text) => callsignsIn(normalize(text)).length > 0)

  it('aucun texte ne montre le marqueur, ni une autre patrouille', () => {
    const all = texts(file)
    expect(all.filter((t) => /[{}]callsign|callsign[{}]/.test(t))).toEqual([])
    const rest = others(mine.id).map((f) => f.name)
    expect(all.filter((t) => rest.some((other) => new RegExp(`\\b${other}\\b`).test(t)))).toEqual(
      [],
    )
    expect(all.filter((t) => t.includes(name)).length).toBeGreaterThan(200)
  })

  it('les identifiants ne bougent pas', () => {
    const ids = (node: unknown): string[] =>
      node && typeof node === 'object'
        ? Object.entries(node).flatMap(([k, v]) => (k === 'id' ? [String(v)] : ids(v)))
        : []
    expect(ids(file)).toEqual(ids(getThemeFile(PILOT, {})))
  })

  it('chaque texte lu a son fichier, pour les deux accents', () => {
    const index = import.meta.glob<AudioIndex>('@content/audio-index.json', {
      import: 'default',
      eager: true,
    })
    setAudioIndex(Object.values(index)[0]!)
    const missing = spoken.flatMap((text) =>
      ['en-US', 'en-GB'].filter((accent) => !audioUrl(text, accent)).map((a) => `${a} ${text}`),
    )
    setAudioIndex(null)
    expect(missing).toEqual([])
  })

  it('le mot appris reste repéré dans sa phrase, et la phrase juste est parfaite', () => {
    const wrong = words.filter((word) => {
      const { text, required } = utterance(word)
      const result = matchUtterance(text, [text], THRESHOLDS.strict, required)
      return !splitExample(word) || !result.ok || result.score !== 1
    })
    expect(wrong.map((w) => w.id)).toEqual([])
  })

  it('chaque nom dit dans une phrase anglaise est repéré par le comparateur', () => {
    const named = spoken.filter((text) => new RegExp(`\\b${name}\\b`).test(text))
    expect(radio.length).toBeGreaterThan(100)
    expect(named.filter((text) => !radio.includes(text))).toEqual([])
  })

  it('refuse la même phrase sous une autre patrouille, ou sans indicatif, même en souple', () => {
    const accepted = radio.flatMap((text) => {
      const said = [...others(mine.id).map((f) => f.name), ''].map((other) =>
        text.replace(new RegExp(`\\b${name}\\b`, 'g'), other),
      )
      return said.filter((heard) => matchUtterance(text, [heard], THRESHOLDS.lenient).ok)
    })
    expect(accepted).toEqual([])
  })

  it('accepte chaque écriture que la reconnaissance donne à ce nom', () => {
    const refused = (mine.homophones ?? []).filter((spelling) => {
      const result = matchUtterance(`Tower, ${name} one, holding short.`, [
        `Tower, ${spelling} 1, holding short.`,
      ])
      return !result.ok || result.score !== 1
    })
    expect(refused).toEqual([])
  })
})

describe('comparateur', () => {
  const say = (expected: string, heard: string) =>
    matchUtterance(expected, [heard], THRESHOLDS.lenient)

  it('un nom écorché passe s’il ressemble plus au sien qu’aux autres', () => {
    expect(say('Tower, Archer one, ready.', 'Tower, Arches 1, ready.').ok).toBe(true)
    expect(say('Tower, Blade one, ready.', 'Tower, Blades 1, ready.').ok).toBe(true)
  })

  it.each([
    // Écritures relevées avec Whisper sur les voix de l'app (BIZ-040)
    ['Wilco, Ninja one.', 'Wilco Ninja I.'],
    ['Ninja one, downwind.', 'Ninja Wands Downwind'],
    ['Wilco, Pinder one.', 'Wilco Pinderwans'],
    ['Say again, Pinder one.', 'Say again, panda wan.'],
    ['Runway one three, QNH one zero one three, Ninja one.', 'Runway 13, Q&H 1013, Ninja I.'],
  ])('lit le numéro collé ou mal écrit : « %s »', (expected, heard) => {
    const result = matchUtterance(expected, [heard], THRESHOLDS.strict)
    expect(result.ok).toBe(true)
  })

  it('ne relit « I » qu’après l’indicatif attendu', () => {
    expect(say('Wilco, Ninja one.', 'Wilco Blade I.').ok).toBe(false)
    const elsewhere = say('Ninja one, one group.', 'Ninja 1, I group.')
    expect(elsewhere.score).toBeLessThan(1)
  })

  it('dit ce qui a été entendu à la place', () => {
    const result = say(
      'Tower, Archer one, ready for departure.',
      'Tower, Ninja 1, ready for departure.',
    )
    expect(result.ok).toBe(false)
    expect(result.lacking).toEqual({ form: 'Archer', heard: 'Ninja' })
  })

  it('le mot appris qui manque passe devant l’indicatif', () => {
    const result = matchUtterance(
      'Tower, Archer one, holding short.',
      ['Tower, Ninja one, waiting here.'],
      THRESHOLDS.lenient,
      { form: 'holding short' },
    )
    expect(result.lacking?.form).toBe('holding short')
  })

  it('ne concerne aucun autre thème, ni le dictionnaire', async () => {
    const rest = themes.filter((theme) => !usesCallsign(theme.id))
    expect(rest.length).toBe(themes.length - 1)
    const spoken = [...rest, await loadDictionary()].flatMap((content) => themeSpeechKeys(content))
    expect(spoken.filter((text) => callsignsIn(normalize(text)).length > 0)).toEqual([])
  })

  it('à la roue d’une quête, une réplique sous un autre indicatif n’est pas dite', () => {
    const choices = [
      { en: 'Archer flight, fenced in, pushing.' },
      { en: 'Darkstar, Archer one, declare the group.' },
    ]
    expect(pickChoice(choices, ['Archer flight, fenced in, pushing.']).pick).toEqual({
      kind: 'picked',
      index: 0,
    })
    const wrong = pickChoice(choices, ['Ninja flight, fenced in, pushing.'])
    expect(wrong.pick.kind).toBe('none')
    expect(wrong.lacking).toEqual({ form: 'Archer', heard: 'Ninja' })
  })
})
