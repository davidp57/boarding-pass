import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ASR_TIMEOUT_MS } from '@/services/api'

import {
  AsrError,
  detectVoiceSupport,
  finishListening,
  isAsrAvailable,
  LISTEN_TIMEOUT_MS,
  listen,
  listenAndMatch,
  resetListening,
  stopListening,
  usesServerRecognition,
} from '../asr'
import { LEVEL_INTERVAL_MS, resetLevelMeter } from '../level'
import { cancelRecording, discardRecording, lastRecording, openTrackCount } from '../recorder'
import { isServerListening } from '../server-asr'
import { getVoiceState, needsSelfAssessment, resetVoiceState } from '../state'
import { setAsrMode } from '../strategy'
import {
  FakeAudioContext,
  FakeMediaRecorder,
  FakeRecognition,
  FakeStream,
  memoryStorage,
} from './fakes'

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1'
const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

let getUserMedia: ReturnType<typeof vi.fn>
let fetchMock: ReturnType<typeof vi.fn>

function answer(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function stubBrowser(userAgent: string) {
  getUserMedia = vi.fn(async () => new FakeStream())
  vi.stubGlobal('navigator', { userAgent, mediaDevices: { getUserMedia } })
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'],
  })
  resetListening()
  resetVoiceState()
  FakeMediaRecorder.instances = []
  FakeAudioContext.instances = []
  resetLevelMeter()
  FakeAudioContext.level = 0
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
  vi.stubGlobal('AudioContext', FakeAudioContext)
  // Safari a aussi une reconnaissance : sur iPhone, elle n'est pas utilisée
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
  stubBrowser(IPHONE)
  fetchMock = vi.fn(async () => answer({ alternatives: ['I have a reservation'] }))
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:moi')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  FakeRecognition.instances = []
  detectVoiceSupport()
})

afterEach(async () => {
  stopListening()
  await cancelRecording()
  discardRecording()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Le micro capte une voix pendant `ms`, puis le silence. */
async function speak(ms: number) {
  FakeAudioContext.level = 0.2
  await vi.advanceTimersByTimeAsync(ms)
  FakeAudioContext.level = 0
}

describe('choix de la reconnaissance', () => {
  it("sur iPhone, l'écoute passe par le serveur", () => {
    expect(isAsrAvailable()).toBe(true)
    expect(usesServerRecognition()).toBe(true)
  })

  it('sur Chrome, par le navigateur ; le réglage peut imposer le serveur', () => {
    stubBrowser(CHROME)
    expect(usesServerRecognition()).toBe(false)
    setAsrMode('server')
    expect(usesServerRecognition()).toBe(true)
  })

  it('sans reconnaissance du navigateur, le serveur la remplace', () => {
    stubBrowser(CHROME)
    vi.stubGlobal('webkitSpeechRecognition', undefined)
    detectVoiceSupport()
    expect(getVoiceState().asrAvailable).toBe(true)
    expect(usesServerRecognition()).toBe(true)
  })
})

describe('écoute par le serveur', () => {
  it('enregistre tant que le micro est tenu, sans couper au silence, et envoie au relâcher', async () => {
    const onSpeechEnd = vi.fn()
    const events: string[] = []
    const pending = listen({ onSpeechEnd, onEvent: (event) => events.push(event.name) })
    await vi.advanceTimersByTimeAsync(300)
    await speak(1500)
    // Trois secondes de silence : l'apprenant cherche ses mots, la capture continue
    await vi.advanceTimersByTimeAsync(3000)
    expect(fetchMock).not.toHaveBeenCalled()
    finishListening()

    expect(await pending).toEqual(['I have a reservation'])
    expect(onSpeechEnd).toHaveBeenCalledOnce()
    // Un seul micro ouvert, et aucune reconnaissance du navigateur
    expect(getUserMedia).toHaveBeenCalledOnce()
    expect(FakeRecognition.instances).toHaveLength(0)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('/api/asr')
    expect(init.method).toBe('POST')
    expect(init.body).toBeInstanceOf(Blob)
    expect(init.headers['Content-Type']).toBe('audio/webm')
    // L'enregistrement envoyé reste là pour « Moi », et le micro est rendu
    expect(lastRecording()?.url).toBe('blob:moi')
    expect(openTrackCount()).toBe(0)
    expect(isServerListening()).toBe(false)
    expect(events).toEqual([
      'start',
      'audiostart',
      'audioend',
      'upload',
      'result',
      'end',
    ])
  })

  it('donne le niveau du micro à la jauge, par une sortie muette', async () => {
    const createGain = vi.spyOn(FakeAudioContext.prototype, 'createGain')
    const levels: number[] = []
    const pending = listen({ onLevel: (level) => levels.push(level) })
    // Le contexte audio est relancé dans le geste, avant toute attente
    const ctx = FakeAudioContext.instances[0]!
    expect(ctx.state).toBe('running')
    await vi.advanceTimersByTimeAsync(LEVEL_INTERVAL_MS * 2)
    await speak(LEVEL_INTERVAL_MS * 2)
    expect(levels.at(0)).toBe(0)
    expect(levels.at(-1)).toBeGreaterThan(0.5)
    // Safari ne fait avancer l'analyseur que s'il mène à une sortie : un gain à 0, rien n'est joué
    const gain = createGain.mock.results[0]!.value
    expect(gain.gain?.value).toBe(0)
    expect(gain.outputs).toEqual([ctx.destination])
    finishListening()
    await pending
    expect(ctx.connected).toBe(0)
  })

  it('un appui sur le micro arrête la capture et envoie ce qui a été dit', async () => {
    const pending = listen()
    await vi.advanceTimersByTimeAsync(300)
    FakeAudioContext.level = 0.2
    await vi.advanceTimersByTimeAsync(800)
    finishListening()
    expect(await pending).toEqual(['I have a reservation'])
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it(`au bout de ${LISTEN_TIMEOUT_MS / 1000} s, la capture s'arrête et part quand même`, async () => {
    FakeAudioContext.level = 0.2
    const pending = listen()
    await vi.advanceTimersByTimeAsync(LISTEN_TIMEOUT_MS - 100)
    expect(fetchMock).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(200)
    expect(await pending).toEqual(['I have a reservation'])
  })

  it("rend la durée de l'aller-retour", async () => {
    fetchMock.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 640))
      return answer({ alternatives: ['hello'] })
    })
    const results: (number | undefined)[] = []
    const pending = listen({
      onEvent: (event) => event.name === 'result' && results.push(event.ms),
    })
    await vi.advanceTimersByTimeAsync(100)
    finishListening()
    await vi.advanceTimersByTimeAsync(700)
    await pending
    expect(results).toEqual([640])
  })

  it("un arrêt pendant la capture n'envoie rien et rend le micro", async () => {
    const pending = listen()
    await vi.advanceTimersByTimeAsync(300)
    stopListening()
    await expect(pending).rejects.toMatchObject({ code: 'aborted' })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(openTrackCount()).toBe(0)
  })

  it("un arrêt pendant l'envoi abandonne la réponse", async () => {
    fetchMock.mockImplementation(() => new Promise(() => {}))
    const pending = listen()
    await vi.advanceTimersByTimeAsync(100)
    finishListening()
    await vi.advanceTimersByTimeAsync(10)
    stopListening()
    await expect(pending).rejects.toMatchObject({ code: 'aborted' })
  })

  it("un appui avant que le micro capte abandonne, sans compter d'échec", async () => {
    let grant: (stream: FakeStream) => void = () => {}
    getUserMedia.mockImplementation(() => new Promise((resolve) => (grant = resolve)))
    const pending = listenAndMatch('I have a reservation')
    await vi.advanceTimersByTimeAsync(0)
    finishListening()
    grant(new FakeStream())
    await expect(pending).rejects.toMatchObject({ code: 'aborted' })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(getVoiceState().consecutiveFailures).toBe(0)
    expect(openTrackCount()).toBe(0)
  })

  it("une écoute abandonnée pendant l'ouverture du micro ne gâche pas la suivante", async () => {
    const grants: ((stream: FakeStream) => void)[] = []
    getUserMedia.mockImplementation(() => new Promise((resolve) => grants.push(resolve)))
    const first = listen()
    // La première écoute attend l'autorisation du micro quand l'apprenant abandonne
    await vi.advanceTimersByTimeAsync(0)
    expect(grants).toHaveLength(1)
    stopListening()
    const second = listen()
    await vi.advanceTimersByTimeAsync(0)
    expect(grants).toHaveLength(2)
    // L'ancienne demande de micro aboutit après le départ de la nouvelle
    grants[0]!(new FakeStream())
    await expect(first).rejects.toMatchObject({ code: 'aborted' })
    grants[1]!(new FakeStream())
    await vi.advanceTimersByTimeAsync(100)
    finishListening()
    expect(await second).toEqual(['I have a reservation'])
    expect(getVoiceState().micUnavailable).toBe(false)
    expect(openTrackCount()).toBe(0)
  })

  it('rien de reconnu : pas de parole', async () => {
    fetchMock.mockImplementation(async () => answer({ alternatives: [] }))
    const pending = listen()
    await vi.advanceTimersByTimeAsync(0)
    finishListening()
    await expect(pending).rejects.toMatchObject({ code: 'no-speech' })
  })

  it('micro refusé : not-allowed', async () => {
    getUserMedia.mockRejectedValue(Object.assign(new Error('refus'), { name: 'NotAllowedError' }))
    await expect(listen()).rejects.toMatchObject({ code: 'not-allowed' })
  })
})

describe('repli sur « Je l’ai dit »', () => {
  async function failWith(error: () => Promise<Response>) {
    fetchMock.mockImplementation(error)
    const pending = listenAndMatch('I have a reservation')
    await vi.advanceTimersByTimeAsync(0)
    finishListening()
    const caught = await pending.catch((e: unknown) => e)
    expect(caught).toBeInstanceOf(AsrError)
    return caught as AsrError
  }

  it('hors ligne : erreur réseau, « Je l’ai dit » tout de suite', async () => {
    const error = await failWith(() => Promise.reject(new TypeError('Failed to fetch')))
    expect(error.code).toBe('network')
    expect(getVoiceState().networkError).toBe(true)
    expect(needsSelfAssessment()).toBe(true)
  })

  it('serveur en erreur ou occupé : « Je l’ai dit » tout de suite', async () => {
    const error = await failWith(async () => answer({ detail: 'serveur occupé' }, 503))
    expect(error.code).toBe('server')
    expect(needsSelfAssessment()).toBe(true)
  })

  it('serveur muet : le délai coupe et « Je l’ai dit » apparaît', async () => {
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_, reject) =>
          init.signal?.addEventListener('abort', () => reject(new DOMException('', 'AbortError'))),
        ),
    )
    const pending = listenAndMatch('I have a reservation')
    await vi.advanceTimersByTimeAsync(0)
    finishListening()
    const caught = pending.catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(ASR_TIMEOUT_MS + 10)
    expect(await caught).toMatchObject({ code: 'network' })
    expect(needsSelfAssessment()).toBe(true)
  })

  it('une réussite efface le repli réseau', async () => {
    await failWith(() => Promise.reject(new TypeError('Failed to fetch')))
    fetchMock.mockImplementation(async () => answer({ alternatives: ['I have a reservation'] }))
    const pending = listenAndMatch('I have a reservation')
    await vi.advanceTimersByTimeAsync(0)
    finishListening()
    expect(await pending).toMatchObject({ ok: true })
    expect(needsSelfAssessment()).toBe(false)
  })
})
