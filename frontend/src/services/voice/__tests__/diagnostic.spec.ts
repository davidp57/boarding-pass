import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { finishListening, resetListening } from '../asr'
import { essayVerdict, ESSAYS, heardCount, runStep, type StepOutcome } from '../diagnostic'
import { openTrackCount } from '../recorder'
import {
  FakeMediaRecorder,
  FakeRecognition,
  FakeStream,
  FakeSynthesis,
  FakeUtterance,
  memoryStorage,
} from './fakes'

const heard: StepOutcome = { heard: true, text: 'workout', error: null }
const deaf: StepOutcome = { heard: false, text: null, error: 'no-speech' }

beforeEach(() => {
  FakeRecognition.instances = []
  resetListening()
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
  vi.stubGlobal('speechSynthesis', new FakeSynthesis())
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => new FakeStream() } })
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:diag')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const essay = (id: string) => ESSAYS.find((e) => e.id === id)!

describe('verdict des essais', () => {
  it('réussi quand chaque écoute a reçu du texte, la lecture ne compte pas', () => {
    expect(essayVerdict(essay('audio'), [])).toBe('pending')
    expect(essayVerdict(essay('audio'), [heard])).toBe('pending')
    expect(essayVerdict(essay('audio'), [heard, heard])).toBe('ok')
    expect(heardCount(essay('audio'), [heard, heard])).toEqual({ heard: 1, total: 1 })
  })

  it('raté dès qu’une écoute ne reçoit rien', () => {
    expect(essayVerdict(essay('meme-mot'), [heard, deaf])).toBe('ko')
    expect(heardCount(essay('meme-mot'), [heard, deaf])).toEqual({ heard: 1, total: 3 })
  })
})

describe('étapes', () => {
  it("journalise les événements d'une écoute, texte compris", async () => {
    const lines: string[] = []
    const pending = runStep({ kind: 'listen', word: 'workout' }, (t) => lines.push(t))
    const r = FakeRecognition.last
    r.onstart?.(new Event('start'))
    r.audioStart()
    r.onspeechstart?.(new Event('speechstart'))
    r.final('workout')
    await expect(pending).resolves.toMatchObject({ heard: true, text: 'workout' })
    expect(lines).toEqual([
      'écoute précédente encore ouverte : non',
      'pistes du micro ouvertes : 0',
      'start',
      'audiostart',
      'speechstart',
      'result « workout »',
      'end',
      'pistes du micro ouvertes : 0',
    ])
  })

  it("avec l'enregistreur, aucune piste ne reste ouverte après l'écoute", async () => {
    const lines: string[] = []
    const pending = runStep({ kind: 'record', word: 'hello' }, (t) => lines.push(t))
    await vi.waitFor(() => expect(openTrackCount()).toBe(1))
    FakeRecognition.last.error('no-speech')
    await expect(pending).resolves.toMatchObject({ heard: false, error: 'no-speech' })
    expect(openTrackCount()).toBe(0)
    expect(lines).toContain('error no-speech')
  })
})

describe('écoutes par le serveur', () => {
  it('l’essai « serveur » fait trois écoutes du même mot par le serveur', () => {
    const steps = essay('serveur').steps
    expect(steps.map((step) => [step.kind, step.word])).toEqual([
      ['server', 'workout'],
      ['server', 'workout'],
      ['server', 'workout'],
    ])
    expect(essay('serveur').extra).toBeUndefined()
  })

  it("passe par le serveur même là où l'app écoute par le navigateur, et rend l'aller-retour", async () => {
    vi.stubGlobal('localStorage', memoryStorage())
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ alternatives: ['workout'] }))),
    )
    const lines: string[] = []
    const pending = runStep({ kind: 'server', word: 'workout' }, (t) => lines.push(t))
    await vi.waitFor(() => expect(openTrackCount()).toBe(1))
    finishListening()
    const outcome = await pending
    expect(outcome).toMatchObject({ heard: true, text: 'workout' })
    expect(outcome.roundTripMs).toBeGreaterThanOrEqual(0)
    expect(FakeRecognition.instances).toHaveLength(0)
    expect(lines.some((line) => /^result « workout » \(aller-retour \d+ ms\)$/.test(line))).toBe(
      true,
    )
    expect(openTrackCount()).toBe(0)
  })

  it('les autres écoutes passent par le navigateur, même sur iPhone', async () => {
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15',
      mediaDevices: { getUserMedia: async () => new FakeStream() },
    })
    const pending = runStep({ kind: 'listen', word: 'workout' }, () => {})
    FakeRecognition.last.final('workout')
    await expect(pending).resolves.toMatchObject({ heard: true })
  })
})
