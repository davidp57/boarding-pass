import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { RECHECK_MS, watchNetwork } from '../network'
import { getVoiceState, resetVoiceState, setOffline } from '../state'

let online: boolean
let answer: () => Promise<Response>
const fetchMock = vi.fn(() => answer())
let stop: () => void

beforeEach(() => {
  vi.useFakeTimers()
  resetVoiceState()
  fetchMock.mockClear()
  online = true
  answer = async () => new Response('{}')
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online)
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  stop()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('watchNetwork', () => {
  it('en ligne, ne demande rien au serveur', async () => {
    stop = watchNetwork()
    await vi.advanceTimersByTimeAsync(RECHECK_MS * 3)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(getVoiceState().offline).toBe(false)
  })

  it('suit une coupure, puis le retour confirmé par le serveur', async () => {
    stop = watchNetwork()
    online = false
    window.dispatchEvent(new Event('offline'))
    expect(getVoiceState().offline).toBe(true)
    online = true
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)
    expect(getVoiceState().offline).toBe(false)
  })

  it('serveur injoignable alors que le navigateur se dit en ligne : redemande jusqu’au retour', async () => {
    answer = () => Promise.reject(new TypeError('Failed to fetch'))
    stop = watchNetwork()
    setOffline(true)
    await vi.advanceTimersByTimeAsync(RECHECK_MS)
    expect(getVoiceState().offline).toBe(true)
    answer = async () => new Response('{}')
    await vi.advanceTimersByTimeAsync(RECHECK_MS)
    expect(getVoiceState().offline).toBe(false)
  })

  it('s’arrête avec le dernier composant', async () => {
    const other = watchNetwork()
    stop = watchNetwork()
    other()
    other()
    setOffline(true)
    await vi.advanceTimersByTimeAsync(RECHECK_MS)
    expect(getVoiceState().offline).toBe(false)
    stop()
    setOffline(true)
    fetchMock.mockClear()
    await vi.advanceTimersByTimeAsync(RECHECK_MS * 2)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
