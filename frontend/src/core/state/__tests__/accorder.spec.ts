import { describe, expect, it } from 'vitest'

import { accorder } from '../accorder'

describe('accorder', () => {
  const texte = 'Je suis presque {mort|morte|mort·e} !'

  it.each([
    ['m', 'Je suis presque mort !'],
    ['f', 'Je suis presque morte !'],
    ['neutre', 'Je suis presque mort·e !'],
  ] as const)('genre %s', (genre, attendu) => {
    expect(accorder(texte, genre)).toBe(attendu)
  })

  it('accorde plusieurs groupes dans un texte', () => {
    const phrase =
      '{Prêt|Prête|Prêt·e} ? {Je suis tellement heureux|Je suis tellement heureuse|Je suis aux anges} !'
    expect(accorder(phrase, 'f')).toBe('Prête ? Je suis tellement heureuse !')
    expect(accorder(phrase, 'neutre')).toBe('Prêt·e ? Je suis aux anges !')
  })

  it('rend tel quel un texte sans groupe', () => {
    expect(accorder('Bonjour ! Vous avez une réservation ?', 'm')).toBe(
      'Bonjour ! Vous avez une réservation ?',
    )
  })
})
