import { describe, expect, it } from 'vitest'

import { isMicFailure, matchUtterance } from '../match'
import { markMissing, missingGroups, missingHint } from '../missing'

const PHRASE = "That was a close call. One more second and they'd have caught us."
const CLOSE_CALL = { form: 'close call', base: 'close call' }

describe('mot appris dit seul', () => {
  const say = (heard: string | string[], required = CLOSE_CALL) =>
    matchUtterance(PHRASE, [heard].flat(), 0.6, required)

  it.each(['close call', 'Close call.', 'a close call', 'closecall'])('« %s »', (heard) => {
    const result = say(heard)
    expect(result).toMatchObject({ ok: false, alone: 'close call' })
    expect(isMicFailure(result)).toBe(false)
  })

  it('une alternative suffit', () => {
    expect(say(['clothes hall', 'close call']).alone).toBe('close call')
  })

  it.each(['close', 'that was a close call', 'close call us', 'banana', ''])(
    '« %s » reste un échec',
    (heard) => {
      const result = say(heard)
      expect(result.alone).toBeUndefined()
      expect(isMicFailure(result)).toBe(true)
    },
  )

  it('vaut pour un homophone et pour le mot tel qu’on l’apprend', () => {
    const lips = { form: 'lips', base: 'lip', homophones: ['lipps'] }
    const alone = (heard: string) =>
      matchUtterance('My lips are very dry today.', [heard], 0.6, lips).alone
    expect(alone('lipps')).toBe('lips')
    expect(alone('lip')).toBe('lip')
  })

  it('une phrase validée n’est jamais « le mot seul »', () => {
    expect(say(PHRASE)).not.toHaveProperty('alone')
  })
})

describe('missingHint', () => {
  it('cite un ou deux mots qui se suivent, comme la phrase les écrit', () => {
    expect(missingHint(PHRASE, [9])).toEqual({ kind: 'quote', text: "they'd" })
    expect(missingHint(PHRASE, [11, 12])).toEqual({ kind: 'quote', text: 'caught us' })
    // La ponctuation du milieu reste : c'est bien une suite de la phrase
    expect(missingHint(PHRASE, [4, 5])).toEqual({ kind: 'quote', text: 'call. One' })
  })

  it('ne recolle pas des mots séparés, et n’en cite pas trois', () => {
    expect(missingHint(PHRASE, [0, 5])).toEqual({ kind: 'part' })
    expect(missingHint(PHRASE, [5, 6, 7])).toEqual({ kind: 'part' })
  })

  it('un tiret seul ne sépare pas deux mots', () => {
    expect(missingHint('Wait – stop there!', [0, 2])).toEqual({
      kind: 'quote',
      text: 'Wait – stop',
    })
  })

  it('rien à dire quand rien ne manque, ou quand tout manque', () => {
    expect(missingHint(PHRASE, [])).toBeNull()
    expect(missingHint('Two nights – please.', [0, 1, 3])).toBeNull()
  })
})

describe('marques dans la phrase', () => {
  const parts = ['That was a ', 'close call', ". One more second and they'd have caught us."]

  it('groupe les mots qui se suivent', () => {
    expect(missingGroups(PHRASE, [0, 1, 4, 5, 12])).toEqual(['That was', 'call. One', 'us'])
  })

  it('coupe aux bords des mots, même à cheval sur le mot appris', () => {
    const pieces = markMissing(parts, [2, 3, 12])
    expect(pieces.filter((piece) => piece.missing)).toEqual([
      { text: 'a ', part: 0, missing: true },
      { text: 'close', part: 1, missing: true },
      { text: 'us', part: 2, missing: true },
    ])
    expect(pieces.map((piece) => piece.text).join('')).toBe(PHRASE)
  })

  it('sans mot manquant, un bout par morceau', () => {
    expect(markMissing(parts, []).map((piece) => piece.text)).toEqual(parts)
  })
})
