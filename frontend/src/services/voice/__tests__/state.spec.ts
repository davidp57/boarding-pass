import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  getVoiceState,
  MAX_FAILURES,
  needsSelfAssessment,
  recordFailure,
  resetFailures,
  resetVoiceState,
  setAvailability,
  subscribeVoiceState,
} from '../state'

beforeEach(() => {
  resetVoiceState()
  setAvailability(true, true)
})

describe('état des services voix', () => {
  it("prévient les abonnés à chaque changement, jusqu'au désabonnement", () => {
    const listener = vi.fn()
    const unsubscribe = subscribeVoiceState(listener)
    recordFailure('Hello!', 'raté')
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ consecutiveFailures: 1 }))
    unsubscribe()
    recordFailure('Hello!', 'raté')
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('rend un nouvel objet à chaque changement', () => {
    const before = getVoiceState()
    recordFailure('Hello!', 'raté')
    expect(getVoiceState()).not.toBe(before)
    expect(before.consecutiveFailures).toBe(0)
  })

  it(`affiche le repli à partir de ${MAX_FAILURES} échecs`, () => {
    recordFailure('Hello!', 'raté')
    expect(needsSelfAssessment()).toBe(false)
    recordFailure('Hello!', 'raté')
    expect(needsSelfAssessment()).toBe(true)
  })

  it('resetFailures efface le compteur et le message', () => {
    recordFailure('Hello!', 'raté')
    recordFailure('Hello!', 'raté')
    resetFailures()
    expect(getVoiceState()).toMatchObject({ consecutiveFailures: 0, lastError: null })
    expect(needsSelfAssessment()).toBe(false)
  })

  it('ne prévient personne quand la disponibilité ne change pas', () => {
    const listener = vi.fn()
    subscribeVoiceState(listener)
    setAvailability(true, true)
    expect(listener).not.toHaveBeenCalled()
  })
})
