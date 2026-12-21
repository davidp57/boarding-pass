import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { resetListening } from '../asr'
import { essayVerdict, ESSAYS, heardCount, runStep, type StepOutcome } from '../diagnostic'
import { openTrackCount } from '../recorder'
import {
  FakeMediaRecorder,
  FakeRecognition,
  FakeStream,
  FakeSynthesis,
  FakeUtterance,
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
