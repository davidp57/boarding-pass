import { describe, expect, it } from 'vitest'

import type { Chain } from '@/types/generated/theme'

import { answerStep, confirmStep, currentStep, isChainFinished, startChain } from '../chain'

const chain: Chain = {
  id: 'arrival',
  title: 'Arrivée',
  setting: "De l'aéroport à l'hôtel",
  steps: [
    {
      id: 'where',
      speaker: 'Driver',
      en: 'Where do you want to go?',
      fr: 'Où voulez-vous aller ?',
      reply: {
        keywords: [['hotel']],
        sample: { en: 'To the hotel, please.', fr: "À l'hôtel, s'il vous plaît." },
      },
    },
    {
      id: 'pay',
      speaker: 'Driver',
      en: 'Here we are!',
      fr: 'Nous y sommes !',
      reply: { keywords: [['thank you', 'thanks']], sample: { en: 'Thank you!', fr: 'Merci !' } },
    },
  ],
}

describe('chaîne question-réponse', () => {
  it('une réponse reconnue débloque la question suivante', () => {
    let state = startChain(chain)
    expect(currentStep(chain, state)?.id).toBe('where')
    const { state: after, result } = answerStep(chain, state, ['the Grand Hotel please'])
    expect(result.ok).toBe(true)
    state = after
    expect(currentStep(chain, state)?.id).toBe('pay')
    expect(state.answers).toEqual([
      { stepId: 'where', said: 'the Grand Hotel please', selfAssessed: false, attempts: 1 },
    ])
  })

  it('une réponse refusée reste sur la question et compte un essai', () => {
    let state = startChain(chain)
    state = answerStep(chain, state, ['the station please']).state
    expect(state).toMatchObject({ index: 0, failures: 1 })
    state = answerStep(chain, state, ['my hotel']).state
    expect(state.answers[0]).toMatchObject({ attempts: 2 })
    expect(state.failures).toBe(0)
  })

  it('« Je l’ai dit » fait avancer avec la réponse modèle', () => {
    const state = confirmStep(chain, startChain(chain))
    expect(state.answers[0]).toEqual({
      stepId: 'where',
      said: 'To the hotel, please.',
      selfAssessed: true,
      attempts: 1,
    })
  })

  it('se termine après la dernière question, puis ne bouge plus', () => {
    let state = startChain(chain)
    state = confirmStep(chain, state)
    expect(isChainFinished(chain, state)).toBe(false)
    state = answerStep(chain, state, ['thanks a lot']).state
    expect(isChainFinished(chain, state)).toBe(true)
    expect(currentStep(chain, state)).toBeNull()
    expect(confirmStep(chain, state)).toBe(state)
    expect(answerStep(chain, state, ['thanks']).state).toBe(state)
  })
})
