import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  cancelRecording,
  discardRecording,
  isRecording,
  isRecordingAvailable,
  lastRecording,
  hasKeptStream,
  MAX_RECORDING_MS,
  openTrackCount,
  resetMicHold,
  retainMic,
  startRecording,
  stopRecording,
} from '../recorder'
import { FakeMediaRecorder, FakeStream } from './fakes'

let streams: FakeStream[]
let getUserMedia: ReturnType<typeof vi.fn>
let urls: string[]
let revoked: string[]

beforeEach(() => {
  streams = []
  urls = []
  revoked = []
  FakeMediaRecorder.instances = []
  getUserMedia = vi.fn(async () => {
    const stream = new FakeStream()
    streams.push(stream)
    return stream
  })
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
    const url = `blob:test/${urls.length}`
    urls.push(url)
    return url
  })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url: string) => {
    revoked.push(url)
  })
})

afterEach(async () => {
  await cancelRecording()
  resetMicHold()
  discardRecording()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('recorder', () => {
  it('dit si le navigateur sait enregistrer', () => {
    expect(isRecordingAvailable()).toBe(true)
    vi.stubGlobal('MediaRecorder', undefined)
    expect(isRecordingAvailable()).toBe(false)
  })

  it('enregistre en mémoire et rend une URL blob', async () => {
    expect(await startRecording()).toBe(true)
    expect(isRecording()).toBe(true)
    const recording = await stopRecording()
    expect(recording?.url).toBe('blob:test/0')
    expect(recording?.blob.type).toBe('audio/webm')
    expect(lastRecording()).toBe(recording)
  })

  it("libère le micro à l'arrêt", async () => {
    await startRecording()
    await stopRecording()
    expect(streams[0]!.tracks[0]!.stopped).toBe(true)
  })

  it('une nouvelle tentative libère la précédente', async () => {
    await startRecording()
    await stopRecording()
    await startRecording()
    expect(revoked).toEqual(['blob:test/0'])
    expect(lastRecording()).toBeNull()
  })

  it("n'envoie rien : aucun fetch", async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    await startRecording()
    await stopRecording()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('rend faux quand le micro est refusé', async () => {
    getUserMedia.mockRejectedValueOnce(new Error('NotAllowedError'))
    expect(await startRecording()).toBe(false)
    expect(isRecording()).toBe(false)
  })

  it('un arrêt avant le départ annule le départ', async () => {
    const starting = startRecording()
    await stopRecording()
    expect(await starting).toBe(false)
    expect(getUserMedia).not.toHaveBeenCalled()
  })

  it("un arrêt pendant l'autorisation du micro annule le départ et libère le micro", async () => {
    let grant: (stream: FakeStream) => void = () => undefined
    getUserMedia.mockImplementationOnce(
      () => new Promise<FakeStream>((resolve) => (grant = resolve)),
    )
    const starting = startRecording()
    await vi.waitFor(() => expect(getUserMedia).toHaveBeenCalled())
    await stopRecording()
    const stream = new FakeStream()
    grant(stream)
    expect(await starting).toBe(false)
    expect(stream.tracks[0]!.stopped).toBe(true)
    expect(isRecording()).toBe(false)
  })

  it("s'arrête seul après la durée maximale", async () => {
    vi.useFakeTimers()
    await startRecording()
    await vi.advanceTimersByTimeAsync(MAX_RECORDING_MS)
    expect(isRecording()).toBe(false)
    expect(lastRecording()?.url).toBe('blob:test/0')
  })

  it("prévient l'appelant quand la durée maximale coupe l'enregistrement", async () => {
    vi.useFakeTimers()
    const onAutoStop = vi.fn()
    await startRecording(onAutoStop)
    await vi.advanceTimersByTimeAsync(MAX_RECORDING_MS - 1)
    expect(onAutoStop).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(onAutoStop).toHaveBeenCalledOnce()
  })

  it('cancelRecording ne garde rien', async () => {
    await startRecording()
    await cancelRecording()
    expect(lastRecording()).toBeNull()
    expect(revoked).toEqual(['blob:test/0'])
  })
})

describe('flux gardé (keep)', () => {
  it('garde le flux entre deux enregistrements, le coupe au dernier micro relâché', async () => {
    const release = retainMic()
    expect(await startRecording(undefined, undefined, true)).toBe(true)
    await stopRecording()
    expect(await startRecording(undefined, undefined, true)).toBe(true)
    await stopRecording()
    expect(getUserMedia).toHaveBeenCalledTimes(1)
    expect(openTrackCount()).toBe(1)
    release()
    expect(openTrackCount()).toBe(0)
  })

  it('deux ouvertures qui se croisent ne laissent aucun flux orphelin', async () => {
    retainMic()
    const pending: ((stream: FakeStream) => void)[] = []
    getUserMedia.mockImplementation(() => new Promise((resolve) => pending.push(resolve)))
    const first = startRecording(undefined, undefined, true)
    await Promise.resolve()
    await cancelRecording()
    const second = startRecording(undefined, undefined, true)
    await Promise.resolve()
    const [s1, s2] = [new FakeStream(), new FakeStream()]
    pending[0]!(s1)
    expect(await first).toBe(false)
    pending[1]!(s2)
    expect(await second).toBe(true)
    // Le premier flux, annulé, est coupé ; seul le second reste ouvert, gardé
    expect(s1.tracks[0]!.stopped).toBe(true)
    expect(openTrackCount()).toBe(1)
    await stopRecording()
    expect(hasKeptStream()).toBe(true)
    resetMicHold()
    expect(openTrackCount()).toBe(0)
  })

  it('un flux gardé rendu muet par le système est rouvert', async () => {
    retainMic()
    await startRecording(undefined, undefined, true)
    await stopRecording()
    Object.assign(streams[0]!.tracks[0]!, { muted: true })
    await startRecording(undefined, undefined, true)
    expect(getUserMedia).toHaveBeenCalledTimes(2)
    expect(streams[0]!.tracks[0]!.stopped).toBe(true)
  })

  it('sans keep (reconnaissance du navigateur), le flux gardé est coupé', async () => {
    retainMic()
    await startRecording(undefined, undefined, true)
    await stopRecording()
    await startRecording()
    await stopRecording()
    expect(openTrackCount()).toBe(0)
  })
})
