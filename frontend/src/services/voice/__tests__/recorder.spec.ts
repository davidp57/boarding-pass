import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  cancelRecording,
  discardRecording,
  isRecording,
  isRecordingAvailable,
  lastRecording,
  MAX_RECORDING_MS,
  startRecording,
  stopRecording,
} from '../recorder'

class FakeTrack {
  stopped = false
  stop() {
    this.stopped = true
  }
}

class FakeStream {
  tracks = [new FakeTrack()]
  getTracks() {
    return this.tracks
  }
}

class FakeMediaRecorder extends EventTarget {
  static instances: FakeMediaRecorder[] = []
  state: 'inactive' | 'recording' = 'inactive'
  mimeType = 'audio/webm'
  constructor(readonly stream: FakeStream) {
    super()
    FakeMediaRecorder.instances.push(this)
  }
  start() {
    this.state = 'recording'
  }
  stop() {
    this.state = 'inactive'
    const data = Object.assign(new Event('dataavailable'), { data: new Blob(['voix']) })
    this.dispatchEvent(data)
    this.dispatchEvent(new Event('stop'))
  }
}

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

  it('cancelRecording ne garde rien', async () => {
    await startRecording()
    await cancelRecording()
    expect(lastRecording()).toBeNull()
    expect(revoked).toEqual(['blob:test/0'])
  })
})
