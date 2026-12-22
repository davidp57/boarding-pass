import { beforeAll, describe, expect, it } from 'vitest'

import { loadDictionary } from '@/content/dictionary'

import { requiredWord, splitExample, type DeckWord, type VocabularyWord } from '../dictionary'
import { matchUtterance, THRESHOLDS, type RequiredWord, type Strictness } from '../match'

const LEVELS = ['lenient', 'normal', 'strict'] as const

function say(
  expected: string,
  heard: string | string[],
  required: RequiredWord,
  strictness: Strictness = 'normal',
) {
  return matchUtterance(expected, [heard].flat(), THRESHOLDS[strictness], required)
}

describe('mot obligatoire', () => {
  const LIPS: RequiredWord = { form: 'lips', base: 'lip', homophones: ['lipps'] }

  it('la phrase exacte est parfaite', () => {
    expect(say('My lips are dry.', 'My lips are dry.', LIPS, 'strict')).toEqual({
      score: 1,
      ok: true,
      missing: [],
      heard: ['My', 'lips', 'are', 'dry.'].map((text) => ({ text, close: false })),
    })
  })

  it.each([
    // Sans mot obligatoire, ces phrases passeraient en souple
    ['There is a long delay today.', 'There is a long dealing today.', 'delay', 'dealing'],
    ['My lips are dry.', 'My leaps are dry.', 'lips', 'leaps'],
    // Même code Double Metaphone et mêmes voyelles : proches au point de valoir 1, sans être pareils
    ['The bat was asleep.', 'The bad was asleep.', 'bat', 'bad'],
    ['Thank you so much.', 'Tank you so much.', 'thank', 'Tank'],
  ])('« %s » entendu « %s » est refusé, même en souple', (expected, heard, form, instead) => {
    expect(matchUtterance(expected, [heard], THRESHOLDS.lenient).ok).toBe(true)
    const result = say(expected, heard, { form }, 'lenient')
    expect(result.ok).toBe(false)
    expect(result.lacking).toEqual({ form, heard: instead })
    expect(result.heard?.filter((w) => w.close).map((w) => w.text)).toEqual([instead])
  })

  it('un homophone vaut le mot, à chaque exigence', () => {
    for (const strictness of LEVELS) {
      const result = say(
        'We swam in the sea.',
        'We swam in the see.',
        { form: 'sea', homophones: ['see'] },
        strictness,
      )
      expect(result).toMatchObject({ ok: true, score: 1 })
    }
  })

  it.each([
    ['Lemme see your photos!', 'Let me see your photos.', 'lemme', 'let me'],
    ['See ya tomorrow!', 'See you tomorrow!', 'see ya', 'see you'],
    ["Are y'all hungry?", 'Are you all hungry?', "y'all", 'you all'],
    ['We stop for elevenses.', 'We stop for 11ces.', 'elevenses', '11ces'],
    ['I dunno.', "I don't know.", 'dunno', "don't know"],
  ])('« %s » écrit « %s » est parfait', (expected, heard, form, spelling) => {
    const result = say(expected, heard, { form, homophones: [spelling] }, 'strict')
    expect(result).toMatchObject({ ok: true, score: 1 })
    expect(result.heard?.some((w) => w.close)).toBe(false)
  })

  it.each([
    ["I don't know whether he's coming.", "I don't know whether there's coming.", 'whether'],
    ['The sea is calm this morning.', 'These sea is calm this morning.', 'sea'],
    ['Few people know this place.', 'We few people know this place.', 'few'],
    ['Do you want some cake?', 'Do you and want some cake?', 'want'],
    ["I can't connect to the Wi-Fi.", 'I connect to the Wi-Fi.', 'connect'],
  ])('un voisin écorché ne prend pas le mot dit : « %s », « %s »', (expected, heard, form) => {
    expect(say(expected, heard, { form })).toMatchObject({ ok: true })
    expect(say(expected, heard, { form }).lacking).toBeUndefined()
  })

  it('le mot appris convient aussi quand sa forme fléchie est bien plus longue', () => {
    const digging = { form: 'digging', base: 'dig' }
    const heard = 'The dog is dig in the garden.'
    expect(say('The dog is digging in the garden.', heard, digging).ok).toBe(true)
  })

  it('un homophone ne vaut le mot qu’à sa place', () => {
    const sea = { form: 'sea', homophones: ['see'] }
    expect(say('I see the sea.', 'I see the see.', sea)).toMatchObject({ ok: true, score: 1 })
    expect(say('I see the sea.', 'I see the.', sea)).toMatchObject({
      ok: false,
      lacking: { form: 'sea', heard: null },
    })
  })

  it('le mot tel qu’on l’apprend convient, sans être parfait', () => {
    const result = say('My lips are dry.', 'My lip are dry.', LIPS)
    expect(result.ok).toBe(true)
    expect(result.score).toBeLessThan(1)
    expect(result.heard?.[1]).toEqual({ text: 'lip', close: true })
  })

  it('le mot oublié est refusé, sans inventer de mot à sa place', () => {
    const result = say('We must reduce waste now.', 'We must reduce now.', { form: 'waste' })
    expect(result.ok).toBe(false)
    expect(result.lacking).toEqual({ form: 'waste', heard: null })
  })

  it('une tout autre phrase ne se donne pas pour le mot', () => {
    expect(say('My lips are dry.', 'Good morning everyone', LIPS).lacking).toEqual({
      form: 'lips',
      heard: null,
    })
    expect(say('My lips are dry.', [], LIPS)).toMatchObject({
      ok: false,
      lacking: { form: 'lips', heard: null },
    })
  })

  it('le mot juste ne sauve pas une phrase trop loin', () => {
    const result = say('My lips are dry.', 'lips', LIPS)
    expect(result.ok).toBe(false)
    expect(result.lacking).toBeUndefined()
  })

  it('une expression se dit en entier, collée ou non', () => {
    const expected = "Let's chill out at home."
    const chill = { form: 'chill out' }
    expect(say(expected, "Let's chill out at home.", chill).ok).toBe(true)
    expect(say(expected, "Let's chillout at home.", chill).ok).toBe(true)
    expect(say(expected, "Let's chill at home.", chill).lacking).toEqual({
      form: 'chill out',
      heard: 'chill',
    })
    expect(say('It was a roundabout.', 'It was a round about.', { form: 'roundabout' }).ok).toBe(
      true,
    )
  })

  it('un mot collé à son voisin compte, s’il y est vraiment', () => {
    expect(say('I like it a lot.', 'I like it alot.', { form: 'lot' }).ok).toBe(true)
  })

  it('parmi plusieurs alternatives, celle qui valide la phrase passe devant', () => {
    const result = say(
      'My lips are very dry today.',
      ['My leaps are very dry today.', 'My lips are very dry to day now.'],
      LIPS,
    )
    expect(result.ok).toBe(true)
    expect(result.lacking).toBeUndefined()
  })
})

describe('les mots du dictionnaire dans leur phrase', () => {
  let words: readonly VocabularyWord[] = []
  beforeAll(async () => {
    words = await loadDictionary()
  })
  const deck = (w: VocabularyWord) => w as unknown as DeckWord

  it('chaque mot a sa forme repérée, et la phrase dite telle quelle est parfaite', () => {
    const wrong = words.filter((w) => {
      const parts = splitExample(deck(w))
      if (parts?.join('') !== w.example.en) return true
      if (parts[1].toLowerCase() !== (w.form ?? w.en).toLowerCase()) return true
      const result = say(w.example.en, w.example.en, requiredWord(deck(w)), 'strict')
      return !result.ok || result.score !== 1
    })
    expect(wrong.map((w) => w.id)).toEqual([])
  })

  it('sans son mot, chaque phrase est refusée, même en souple', () => {
    const passing = words.filter((w) => {
      const [before, , after] = splitExample(deck(w))!
      return say(w.example.en, `${before} ${after}`, requiredWord(deck(w)), 'lenient').ok
    })
    expect(passing.map((w) => w.id)).toEqual([])
  })

  it('repère la forme fléchie, avec sa casse', () => {
    const word = (en: string, example: string, form?: string) =>
      ({ en, form, example: { en: example, fr: '' } }) as DeckWord
    expect(splitExample(word('lip', 'My lips are dry.', 'lips'))).toEqual([
      'My ',
      'lips',
      ' are dry.',
    ])
    expect(splitExample(word('fancy', 'Fancy a cuppa?'))).toEqual(['', 'Fancy', ' a cuppa?'])
    expect(splitExample(word('lip', 'My lips are dry.'))).toBeNull()
  })
})
