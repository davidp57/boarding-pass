import { describe, expect, it } from 'vitest'

import { expandSlang, matchKeywords } from '../keywords'

const slang = [
  { id: 'gg', short: 'gg', long: 'good game', fr: 'bien joué', pron: 'dji-dji' },
  { id: 'cya', short: 'cya', long: 'see you', fr: 'à plus', pron: 'si-ya' },
]

describe('matchKeywords', () => {
  it('accepte une réponse libre qui contient les mots-clés', () => {
    const result = matchKeywords([['hotel']], ['to the Lotte Hotel please'])
    expect(result).toEqual({
      ok: true,
      matched: [0],
      missing: [],
      heard: 'to the Lotte Hotel please',
    })
  })

  it('une variante suffit dans chaque groupe', () => {
    expect(matchKeywords([['taxi', 'cab'], ['airport']], ['A cab to the airport']).ok).toBe(true)
  })

  it('refuse une réponse à qui il manque un groupe, et dit lequel', () => {
    const result = matchKeywords([['taxi', 'cab'], ['airport']], ['A cab to the hotel'])
    expect(result).toMatchObject({ ok: false, matched: [0], missing: [1] })
  })

  it('une variante de plusieurs mots se cherche d’un bloc', () => {
    expect(matchKeywords([['thank you']], ['thank you so much']).ok).toBe(true)
    expect(matchKeywords([['thank you']], ['you thank']).ok).toBe(false)
  })

  it('les mots entiers seulement : « here » ne se trouve pas dans « there »', () => {
    expect(matchKeywords([['here']], ['over there']).ok).toBe(false)
  })

  it('normalise la réponse comme le comparateur : contractions, nombres, ponctuation', () => {
    expect(matchKeywords([['let us go']], ["Let's go!"]).ok).toBe(true)
    expect(matchKeywords([['ten', 'days']], ['10 days']).ok).toBe(true)
    expect(matchKeywords([['i am']], ["I'm ready"]).ok).toBe(true)
  })

  it('garde l’alternative qui retrouve le plus de groupes', () => {
    const result = matchKeywords(
      [['yes'], ['reservation']],
      ['yes I have a revolution', 'yes I have a reservation'],
    )
    expect(result).toMatchObject({ ok: true, heard: 'yes I have a reservation' })
  })

  it('sans alternative, rien n’est reconnu', () => {
    expect(matchKeywords([['hotel']], [])).toEqual({
      ok: false,
      matched: [],
      missing: [0],
      heard: '',
    })
  })
})

describe('expandSlang', () => {
  it('ajoute la forme longue et les lettres épelées du jargon', () => {
    expect(expandSlang([['gg', 'well played'], ['bye']], slang)).toEqual([
      ['gg', 'good game', 'g g', 'well played'],
      ['bye'],
    ])
  })

  it('accepte « good game » ou « G G » pour gg', () => {
    const groups = expandSlang([['gg']], slang)
    expect(matchKeywords(groups, ['good game everyone']).ok).toBe(true)
    expect(matchKeywords(groups, ['G G']).ok).toBe(true)
    expect(matchKeywords(groups, ['GG!']).ok).toBe(true)
  })
})

describe('tolérance des mots-clés', () => {
  it('un mot-clé long écorché passe selon le seuil', () => {
    expect(matchKeywords([['workout']], ['I did my walkout'], 0.6).ok).toBe(true)
    expect(matchKeywords([['workout']], ['I did my walkout'], 0.9).ok).toBe(false)
  })

  it('un mot-clé long ne passe pas pour un mot d’une autre première lettre', () => {
    expect(matchKeywords([['there']], ['where is it'], 0.6).ok).toBe(false)
    expect(matchKeywords([['right']], ['good night'], 0.6).ok).toBe(false)
  })

  it('un mot-clé court doit être exact, ou un homophone', () => {
    expect(matchKeywords([['yes']], ['yet'], 0.6).ok).toBe(false)
    expect(matchKeywords([['gym']], ['the jim'], 0.9).ok).toBe(true)
  })
})
