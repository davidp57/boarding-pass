import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError, asrApi, NetworkError } from '@/services/api'

import {
  describeTake,
  heardLine,
  MIC_PROFILES,
  releaseTake,
  startTake,
  stopTake,
  transcribeTake,
  treatmentState,
  type MicTake,
} from '../mic-compare'
import { MAX_RECORDING_MS, openTrackCount } from '../recorder'
import { FakeMediaRecorder, FakeStream } from './fakes'

const profile = (id: string) => MIC_PROFILES.find((p) => p.id === id)!
let getUserMedia: ReturnType<typeof vi.fn>

beforeEach(() => {
  getUserMedia = vi.fn(async () => new FakeStream({ echoCancellation: false, sampleRate: 48_000 }))
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  let n = 0
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:take/${n++}`)
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const take = (value: Partial<MicTake> = {}): MicTake => ({
  url: 'blob:x',
  blob: new Blob([new Uint8Array(12_000)], { type: 'audio/mp4' }),
  settings: { echoCancellation: true, sampleRate: 48_000, channelCount: 1 },
  durationMs: 2000,
  text: null,
  error: null,
  ...value,
})

describe('prises', () => {
  it("la première prise demande exactement ce que l'app demande", async () => {
    await startTake(profile('app'), () => undefined)
    await stopTake()
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true })
  })

  it('chaque réglage est demandé tel quel, et rendu tel que la piste l’applique', async () => {
    expect(await startTake(profile('brut'), () => undefined)).toBeNull()
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    })
    const result = await stopTake()
    expect(result?.settings).toEqual({ echoCancellation: false, sampleRate: 48_000 })
    expect(openTrackCount()).toBe(0)
  })

  it('la prise suivante ne libère pas la précédente : les deux se réécoutent', async () => {
    await startTake(profile('app'), () => undefined)
    const first = await stopTake()
    await startTake(profile('brut'), () => undefined)
    await stopTake()
    expect(URL.revokeObjectURL).not.toHaveBeenCalledWith(first!.url)
    releaseTake(first!)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(first!.url)
  })

  it('une prise arrêtée par la garde de durée reste gardée', async () => {
    vi.useFakeTimers()
    const stopped = vi.fn()
    await startTake(profile('app'), stopped)
    await vi.advanceTimersByTimeAsync(MAX_RECORDING_MS)
    expect(stopped).toHaveBeenCalledOnce()
    expect(await stopTake()).not.toBeNull()
  })

  it('dit pourquoi le micro manque', async () => {
    getUserMedia.mockRejectedValueOnce(Object.assign(new Error(), { name: 'NotAllowedError' }))
    expect(await startTake(profile('app'), () => undefined)).toBe('micro refusé')
    getUserMedia.mockRejectedValueOnce(new Error())
    expect(await startTake(profile('app'), () => undefined)).toBe('micro indisponible')
  })
})

describe('transcription', () => {
  it('rend le texte, le silence ou la raison de l’échec', async () => {
    const recognize = vi.spyOn(asrApi, 'recognize')
    recognize.mockResolvedValueOnce({ alternatives: [' Excuse me. '] })
    expect(await transcribeTake(take())).toEqual({ text: 'Excuse me.', error: null })
    recognize.mockResolvedValueOnce({ alternatives: [] })
    expect(await transcribeTake(take())).toEqual({ text: '', error: null })
    recognize.mockRejectedValueOnce(new ApiError(503, 'occupé'))
    expect(await transcribeTake(take())).toEqual({ text: null, error: 'erreur 503' })
    recognize.mockRejectedValueOnce(new NetworkError(new TypeError()))
    expect(await transcribeTake(take())).toEqual({ text: null, error: 'réseau absent' })
  })
})

describe('description', () => {
  it('un réglage que le navigateur ignore se dit « non réglable »', () => {
    expect(treatmentState({}, 'noiseSuppression')).toBe('non réglable')
    expect(treatmentState({ echoCancellation: false }, 'echoCancellation')).toBe('non')
    expect(treatmentState({ echoCancellation: true }, 'echoCancellation')).toBe('oui')
  })

  it('donne les traitements, la capture, la durée, le format et le débit', () => {
    expect(describeTake(take())).toEqual([
      'Appliqué : écho oui · bruit non réglable · volume automatique non réglable',
      'Capture : 48,0 kHz, 1 canal',
      'Durée : 2,0 s',
      'Format : audio/mp4',
      'Débit : 48 kbit/s (12 Ko)',
    ])
  })

  it('distingue l’attente, le silence, le texte et l’échec', () => {
    expect(heardLine(take())).toBe('Whisper écoute…')
    expect(heardLine(take({ text: '' }))).toBe("Whisper n'a rien entendu")
    expect(heardLine(take({ text: 'Hi.' }))).toBe('Whisper a compris : « Hi. »')
    expect(heardLine(take({ error: 'erreur 503' }))).toBe('Whisper : erreur 503')
  })
})
