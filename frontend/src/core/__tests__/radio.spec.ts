import { describe, expect, it } from 'vitest'

import { pickChoice } from '../bonus/choice'
import { matchUtterance, normalize, THRESHOLDS } from '../match'
import { fixWriting, numberSound, plainWord, radioReader, spellsDigits } from '../radio'

const score = (expected: string, ...heard: string[]) => matchUtterance(expected, heard).score

/** Le texte entendu, relu pour cette phrase attendue. */
const read = (expected: string, heard: string) =>
  normalize(radioReader(normalize(expected).map(plainWord))(heard)).join(' ')

describe('spellsDigits', () => {
  it.each([
    ['Ninja one one', true],
    ['Runway one tree', true],
    ['Squawk two niner niner one', true],
    ['Runway eleven', false],
    ['Room twenty-one', false],
    ['Table for two, please', false],
    ['tree', false],
    ['Three six decimal', true],
  ])('%s : %s', (expected, spelled) => {
    expect(spellsDigits(normalize(expected).map(plainWord))).toBe(spelled)
  })
})

describe('radioReader', () => {
  it('épelle un nombre dont les chiffres sont ceux de l’attendu', () => {
    expect(read('squawk four two one five', 'squawk 4215')).toBe('squawk four two one five')
  })

  it('laisse tel quel un nombre qui n’est pas dans l’attendu', () => {
    expect(read('runway three one', 'runway 13')).toBe('runway thirteen')
    expect(read('ninja one one', 'ninja 111')).toBe('ninja one hundred eleven')
  })

  it('avance dans l’attendu : « 20 » est « twenty » avant d’être « two zero »', () => {
    expect(
      read('bullseye two seven zero, twenty, level two two zero', 'bullseye 270-20 level 220'),
    ).toBe('bullseye two seven zero twenty level two two zero')
  })

  it('sépare des nombres collés par la reconnaissance', () => {
    expect(read('zero four five, forty', '04540')).toBe('zero four five forty')
  })

  it('avance aussi après un chiffre seul', () => {
    expect(read('ninja one one, eleven miles', 'ninja 1-1, 11 miles')).toBe(
      'ninja one one eleven miles',
    )
  })

  it('garde les zéros en tête et le point d’un nombre inattendu', () => {
    expect(read('one one, seven', '07')).toBe('zero seven')
    expect(read('one two', '1.2')).toBe('one decimal two')
  })

  it('n’épelle jamais un ordinal', () => {
    expect(read('one one, eleventh', '11th')).toBe('eleventh')
  })
})

describe('fixWriting', () => {
  it.each([
    ['4,000 feet', '4000 feet'],
    ['1,250,000', '1250000'],
    ['10,20', '10,20'],
    ['1,2345', '1,2345'],
    ['Q&H1012', 'QNH 1012'],
    ['Q&Hello', 'Q&Hello'],
  ])('%s → %s', (heard, fixed) => {
    expect(fixWriting(heard)).toBe(fixed)
  })
})

describe('numberSound', () => {
  it.each([
    ['four', 'four'],
    ['for', 'four'],
    ['third', 'third'],
    ['twentieth', 'twentieth'],
    ['night', undefined],
    ['fine', undefined],
  ])('%s → %s', (word, number) => {
    expect(numberSound(word)).toBe(number)
  })
})

describe('nombres dits chiffre par chiffre', () => {
  it.each([
    // [attendu, entendu] : transcriptions de Whisper, plus les variantes d'écriture
    ['Roger, Ninja one one.', 'Roger, Ninja 11.'],
    ['Ninja one one, standby.', 'Ninja 1-1, standby.'],
    ['Darkstar, Ninja one one, say again.', 'Darkstar Ninja11 say again.'],
    ['Squawk four two one five, Ninja one one.', 'Squawk 4215, Ninja 11.'],
    ['Ninja one one, squawk four two one five.', 'Ninja 1-1, squawk 4-2-1-5'],
    ['Runway one three, QNH one zero one three.', 'Runway 13, Q&H 1013.'],
    ['Join runway two three, QNH one zero one two.', 'Join runway 23, Q&H1012'],
    ['QNH one zero one two.', 'QNH-1012'],
    // Zéros en tête
    ['Turn right heading zero six zero degrees.', 'Turn right heading 060 degrees.'],
    ['Bullseye zero four five, forty, twenty thousand.', 'Bullseye 04540, 20,000.'],
    // Fréquences
    ['Contact tower one one eight decimal seven.', 'Contact Tower 118.7.'],
    ['Contact tower one one eight decimal seven.', 'Contact Tower 118 decimal 7.'],
    ['Contact tower one one eight decimal seven.', 'Contact Tower 118 point 7.'],
    ['Contact tower one one eight point seven.', 'Contact Tower 118.7'],
    ['Contact tower one three one decimal zero.', 'Contact Tower 131 decimal 0.'],
    // Formes radio
    ['Squawk three five one niner.', 'Squawk 3519.'],
    ['QNH one zero one fife.', 'Q&H 1015'],
    ['Runway one tree.', 'runway 13'],
    ['One, two, tree, four, fife…', '1, 2, 3, 4, 5.'],
    ['Runway one three.', 'Runway one tree.'],
  ])('%s / %s', (expected, heard) => {
    expect(score(expected, heard)).toBe(1)
  })

  it('garde les mots tels que la reconnaissance les a écrits', () => {
    const { heard } = matchUtterance('Roger, Ninja one one.', ['Roger, Ninja 11.'])
    expect(heard).toEqual([
      { text: 'Roger,', close: false },
      { text: 'Ninja', close: false },
      { text: '11.', close: false },
    ])
  })

  it('« Q&H » vaut QNH, même sans nombre', () => {
    expect(score('QNH', 'Q&H')).toBe(1)
    expect(score('Ninja one one, read back the QNH.', 'Ninja 1-1, read back the Q&H.')).toBe(1)
  })
})

describe('un mauvais nombre ne passe pas par la seconde lecture', () => {
  it.each([
    ['Runway three one.', 'Runway 13.'],
    ['Runway one three.', 'Runway 31.'],
    ['Ninja one one, runway three one.', 'Ninja 11, runway 13.'],
    ['Ninja one one, runway three one.', 'Ninja 11, runway 311.'],
    ['Ninja one one, runway three one.', 'Ninja 11, runway 3.'],
    ['Ninja one one, squawk four two one five.', 'Ninja 11, squawk 4251.'],
    ['Contact one one eight decimal seven.', 'Contact 118.6.'],
    ['Ninja one one, contact one one eight decimal seven.', 'Ninja 11, contact 1187.'],
    ['Heading zero six zero, Ninja one one.', 'Heading 60, Ninja 11.'],
    ['QNH one zero one three, Ninja one one.', 'Q&H 1012, Ninja 11.'],
    ['Four thousand feet, Ninja one one.', '5,000 feet, Ninja 11.'],
    // Mot ressemblant, nombre en trop écrit en lettres, multiplicateur, zéro en tête
    ['Ninja one one, eight miles.', 'Ninja 11, night miles.'],
    ['Ninja one one, five miles.', 'Ninja 11, fine miles.'],
    ['Ninja one one.', 'Ninja 11 to.'],
    ['Ninja one one, five miles.', 'Ninja 11, 5 million miles.'],
    ['Ninja one one, ten knots.', 'Ninja 11, 010 knots.'],
    ['Ninja one one, runway three one.', 'Ninja 11, runway 31, 1st.'],
  ])('%s / %s', (expected, heard) => {
    expect(matchUtterance(expected, [heard], THRESHOLDS.lenient).ok).toBe(false)
  })

  it('un ordinal compte comme un nombre', () => {
    const expected = 'Texaco, Ninja one one, my wingman goes first, lower on fuel.'
    const right = 'Texaco, Ninja 11, my wingman goes 1st, lower on fuel.'
    expect(score(expected, right)).toBe(1)
    expect(score(expected, right.replace('1st', '3rd'))).toBeLessThan(0.75)
  })

  it('un nombre écrit pour son homophone passe', () => {
    const expected = 'Ninja one one, runway one three, cleared for take-off.'
    expect(score(expected, 'Ninja 11, runway 13, cleared 4 take-off.')).toBeGreaterThan(0.9)
  })

  it('un mot ordinaire ne vaut que le nombre dont il est l’homophone', () => {
    const heard = 'Ninja 11, confirmed to aircraft.'
    expect(score('Ninja one one, confirm two aircraft.', heard)).toBeGreaterThan(0.9)
    expect(score('Ninja one one, confirm eight aircraft.', heard)).toBeLessThan(0.6)
    expect(score('Squawk two niner four niner one.', 'Squawk 29 or 9 or 1.')).toBeLessThan(0.75)
  })

  it('départage deux répliques qui ne diffèrent que par la piste', () => {
    const choices = [{ en: 'Runway one three, wilco.' }, { en: 'Runway three one, wilco.' }]
    expect(pickChoice(choices, ['Runway 31, wilco.']).pick).toEqual({ kind: 'picked', index: 1 })
  })
})

describe('les nombres ordinaires ne changent pas', () => {
  // Scores relevés avant l'ajout de la seconde lecture
  it.each([
    ['I am eleven.', 'I am 11.', 1],
    ['Room twenty-one.', 'Room 21.', 1],
    ['It costs one hundred five dollars.', 'It costs 105 dollars.', 1],
    ['The train leaves at ten fifteen.', 'The train leaves at 10:15.', 1],
    // « eleven » reste « eleven » : ni « one one », ni un nombre voisin
    ['eleven', '1-1', 0],
    ['Two fifty, please.', '250, please.', 0.857143],
    ['I am thirteen.', 'I am 31.', 0.911111],
    // Hors chiffres épelés, les formes radio restent des mots à part
    ['tree', 'three', 0.8],
    ['niner', 'nine', 0.8],
  ])('%s / %s : %f', (expected, heard, expectedScore) => {
    expect(score(expected, heard)).toBeCloseTo(expectedScore, 5)
  })

  it('« 50,000 » est cinquante mille, et rien d’autre', () => {
    expect(score('About fifty thousand.', 'About 50,000.')).toBe(1)
    expect(score('About fifty thousand.', 'About 60,000.')).toBeLessThan(0.6)
  })
})
