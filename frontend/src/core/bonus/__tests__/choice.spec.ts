import { describe, expect, it } from 'vitest'

import { pickChoice } from '../choice'

const wheel = [
  { en: 'Yes, I can help you.' },
  { en: 'What monster?' },
  { en: 'Sorry, I have no time.' },
]

describe('départage des répliques à la voix', () => {
  it('choisit la réplique dite', () => {
    expect(pickChoice(wheel, ['what monster']).pick).toEqual({ kind: 'picked', index: 1 })
    expect(pickChoice(wheel, ['sorry I have no time']).pick).toEqual({ kind: 'picked', index: 2 })
  })

  it('garde la meilleure alternative de la reconnaissance', () => {
    expect(pickChoice(wheel, ['what', 'yes I can help you']).pick).toEqual({
      kind: 'picked',
      index: 0,
    })
  })

  it('rend le score de chaque réplique, dans l’ordre de la roue', () => {
    const { scores } = pickChoice(wheel, ['what monster'])
    expect(scores).toHaveLength(3)
    expect(scores[1]).toBe(1)
  })

  it('propose les deux plus proches quand deux répliques se ressemblent', () => {
    const close = [
      { en: 'I can help you now.' },
      { en: 'I can help you later.' },
      { en: 'Go away!' },
    ]
    expect(pickChoice(close, ['I can help you']).pick).toEqual({
      kind: 'doubt',
      candidates: [0, 1],
    })
  })

  it('propose les deux plus proches sur un score moyen', () => {
    // « no time » : 2 mots sur 5 de la troisième réplique, sous le seuil de validation.
    expect(pickChoice(wheel, ['no time']).pick).toMatchObject({ kind: 'doubt', candidates: [2, 0] })
  })

  it('ne choisit rien quand rien ne ressemble', () => {
    expect(pickChoice(wheel, ['banana']).pick).toEqual({ kind: 'none' })
    expect(pickChoice(wheel, []).pick).toEqual({ kind: 'none' })
  })

  it('suit le seuil de l’exigence de prononciation', () => {
    // « what monsta » : un mot écorché sur deux
    expect(pickChoice(wheel, ['what monsta'], 0.6).pick).toEqual({ kind: 'picked', index: 1 })
    expect(pickChoice(wheel, ['what monsta'], 0.9).pick.kind).not.toBe('picked')
  })
})
