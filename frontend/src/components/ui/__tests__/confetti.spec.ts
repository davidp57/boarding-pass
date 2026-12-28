import confetti from 'canvas-confetti'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { celebrate } from '../confetti'

vi.mock('canvas-confetti', () => ({ default: vi.fn() }))

const prefer = (reduced: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduced && query.includes('prefers-reduced-motion'),
  }))

beforeEach(() => vi.mocked(confetti).mockClear())
afterEach(() => vi.unstubAllGlobals())

describe('confettis', () => {
  it('partent à une réussite et à une fin', () => {
    prefer(false)
    celebrate('small')
    expect(confetti).toHaveBeenCalledTimes(1)
    celebrate('big')
    expect(confetti).toHaveBeenCalledTimes(4)
  })

  it('ne partent pas sous « animations réduites »', () => {
    prefer(true)
    celebrate('small')
    celebrate('big')
    expect(confetti).not.toHaveBeenCalled()
  })
})
