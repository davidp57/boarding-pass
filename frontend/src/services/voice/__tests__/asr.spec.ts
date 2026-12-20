import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ASR_MESSAGES,
  AsrError,
  detectVoiceSupport,
  isAsrAvailable,
  listen,
  listenAndMatch,
  LISTEN_TIMEOUT_MS,
  MAX_ALTERNATIVES,
  stopListening,
} from '../asr'
import { getVoiceState, needsSelfAssessment, resetVoiceState } from '../state'
import { FakeRecognition, FakeSynthesis, FakeUtterance } from './fakes'

beforeEach(() => {
  FakeRecognition.instances = []
  resetVoiceState()
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
  vi.stubGlobal('speechSynthesis', new FakeSynthesis())
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
  detectVoiceSupport()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

/** Lance `run`, attend que la reconnaissance démarre, puis joue `script` dessus. */
async function withRecognition<T>(run: () => Promise<T>, script: (r: FakeRecognition) => void) {
  const pending = run()
  const recognition = FakeRecognition.last
  expect(recognition.started).toBe(true)
  script(recognition)
  return pending
}

describe('détection', () => {
  it('trouve webkitSpeechRecognition ou SpeechRecognition', () => {
    expect(isAsrAvailable()).toBe(true)
    vi.stubGlobal('webkitSpeechRecognition', undefined)
    expect(isAsrAvailable()).toBe(false)
    vi.stubGlobal('SpeechRecognition', FakeRecognition)
    expect(isAsrAvailable()).toBe(true)
  })

  it("publie la disponibilité dans l'état", () => {
    expect(getVoiceState()).toMatchObject({ asrAvailable: true, ttsAvailable: true })
    vi.stubGlobal('webkitSpeechRecognition', undefined)
    vi.stubGlobal('speechSynthesis', undefined)
    detectVoiceSupport()
    expect(getVoiceState()).toMatchObject({ asrAvailable: false, ttsAvailable: false })
    expect(needsSelfAssessment()).toBe(true)
  })
})

describe('listen', () => {
  it('écoute en anglais américain, cinq alternatives, une seule phrase', async () => {
    await withRecognition(listen, (r) => {
      expect(r.lang).toBe('en-US')
      expect(r.maxAlternatives).toBe(MAX_ALTERNATIVES)
      expect(r.continuous).toBe(false)
      expect(r.interimResults).toBe(false)
      r.final('hello')
    })
  })

  it('rend les alternatives du résultat final, dans leur ordre', async () => {
    const alternatives = await withRecognition(listen, (r) =>
      r.final(' hello ', 'hollow', 'yellow'),
    )
    expect(alternatives).toEqual(['hello', 'hollow', 'yellow'])
  })

  it('transmet le texte provisoire quand on le demande', async () => {
    const onInterim = vi.fn()
    await withRecognition(
      () => listen({ onInterim }),
      (r) => {
        expect(r.interimResults).toBe(true)
        r.interim('I would')
        r.interim('I would like ')
        r.final('I would like a coffee')
      },
    )
    expect(onInterim.mock.calls).toEqual([['I would'], ['I would like']])
  })

  it("s'arrête au premier silence", async () => {
    await withRecognition(listen, (r) => {
      r.onspeechend?.(new Event('speechend'))
      expect(r.stopped).toBe(true)
      r.final('hello')
    })
  })

  it("rejette avec « unavailable » quand l'API manque", async () => {
    vi.stubGlobal('webkitSpeechRecognition', undefined)
    await expect(listen()).rejects.toMatchObject({ code: 'unavailable' })
  })

  it.each([
    ['not-allowed', 'not-allowed'],
    ['service-not-allowed', 'not-allowed'],
    ['no-speech', 'no-speech'],
    ['network', 'network'],
    ['aborted', 'aborted'],
    ['audio-capture', 'audio-capture'],
    ['language-not-supported', 'other'],
  ] as const)('traduit l’erreur %s en message français (%s)', async (browserCode, code) => {
    const error = await withRecognition(listen, (r) => r.error(browserCode)).catch((e) => e)
    expect(error).toBeInstanceOf(AsrError)
    expect(error.code).toBe(code)
    expect(error.message).toBe(ASR_MESSAGES[code])
  })

  it('compte une fin sans résultat comme un silence', async () => {
    await expect(withRecognition(listen, (r) => r.end())).rejects.toMatchObject({
      code: 'no-speech',
    })
  })

  it('abandonne au bout du délai maximal', async () => {
    vi.useFakeTimers()
    const pending = listen().catch((e) => e)
    const r = FakeRecognition.last
    await vi.advanceTimersByTimeAsync(LISTEN_TIMEOUT_MS)
    const error = await pending
    expect(r.aborted).toBe(true)
    expect(error.code).toBe('timeout')
  })

  it("conclut sur le délai même si le navigateur n'émet pas de fin", async () => {
    vi.useFakeTimers()
    const pending = listen({ timeoutMs: 500 }).catch((e) => e)
    const r = FakeRecognition.last
    r.abort = () => (r.aborted = true)
    await vi.advanceTimersByTimeAsync(500)
    expect((await pending).code).toBe('timeout')
  })

  it("une nouvelle écoute interrompt l'ancienne", async () => {
    const first = listen().catch((e) => e)
    const old = FakeRecognition.last
    const second = listen()
    expect(old.aborted).toBe(true)
    expect((await first).code).toBe('aborted')
    FakeRecognition.last.final('hello')
    await expect(second).resolves.toEqual(['hello'])
  })

  it("stopListening interrompt l'écoute", async () => {
    const pending = listen().catch((e) => e)
    stopListening()
    expect((await pending).code).toBe('aborted')
  })

  it('rejette si le navigateur refuse de démarrer', async () => {
    vi.stubGlobal(
      'webkitSpeechRecognition',
      class extends FakeRecognition {
        override start() {
          throw new DOMException('already started', 'InvalidStateError')
        }
      },
    )
    await expect(listen()).rejects.toMatchObject({ code: 'other' })
  })
})

describe('listenAndMatch', () => {
  const expected = "I'd like a coffee, please."

  it('renvoie le résultat du comparateur sur les alternatives', async () => {
    const result = await withRecognition(
      () => listenAndMatch(expected),
      (r) => r.final('I like coffee', 'I would like a coffee please'),
    )
    expect(result).toEqual({ score: 1, ok: true, missing: [] })
    expect(getVoiceState().consecutiveFailures).toBe(0)
  })

  it('affiche le repli après deux échecs sur la même phrase', async () => {
    await withRecognition(
      () => listenAndMatch(expected),
      (r) => r.final('tea'),
    )
    expect(needsSelfAssessment()).toBe(false)
    await withRecognition(
      () => listenAndMatch(expected),
      (r) => r.error('no-speech'),
    ).catch(() => {})
    expect(getVoiceState().consecutiveFailures).toBe(2)
    expect(getVoiceState().lastError).toBe(ASR_MESSAGES['no-speech'])
    expect(needsSelfAssessment()).toBe(true)
  })

  it('repart de zéro sur une nouvelle phrase ou après une réussite', async () => {
    await withRecognition(
      () => listenAndMatch(expected),
      (r) => r.final('tea'),
    )
    await withRecognition(
      () => listenAndMatch('Hello!'),
      (r) => r.final('yellow'),
    )
    expect(getVoiceState().consecutiveFailures).toBe(1)
    await withRecognition(
      () => listenAndMatch('Hello!'),
      (r) => r.final('hello'),
    )
    expect(getVoiceState().consecutiveFailures).toBe(0)
  })

  it('un micro refusé affiche le repli tout de suite', async () => {
    const error = await withRecognition(
      () => listenAndMatch(expected),
      (r) => r.error('not-allowed'),
    ).catch((e) => e)
    expect(error.code).toBe('not-allowed')
    expect(getVoiceState().permissionDenied).toBe(true)
    expect(needsSelfAssessment()).toBe(true)
  })

  it('un micro absent affiche le repli, une réussite le retire', async () => {
    await withRecognition(
      () => listenAndMatch(expected),
      (r) => r.error('audio-capture'),
    ).catch(() => {})
    expect(needsSelfAssessment()).toBe(true)
    await withRecognition(
      () => listenAndMatch(expected),
      (r) => r.final('I would like a coffee please'),
    )
    expect(needsSelfAssessment()).toBe(false)
  })

  it('une écoute interrompue ne compte pas comme un échec', async () => {
    await withRecognition(
      () => listenAndMatch(expected),
      (r) => r.error('aborted'),
    ).catch(() => {})
    expect(getVoiceState().consecutiveFailures).toBe(0)
  })

  it.each(['network', 'no-speech'])('l’erreur %s compte comme un échec', async (code) => {
    await withRecognition(
      () => listenAndMatch(expected),
      (r) => r.error(code),
    ).catch(() => {})
    expect(getVoiceState().consecutiveFailures).toBe(1)
  })

  it("sans API, l'état passe au repli", async () => {
    vi.stubGlobal('webkitSpeechRecognition', undefined)
    await expect(listenAndMatch(expected)).rejects.toMatchObject({ code: 'unavailable' })
    expect(getVoiceState().asrAvailable).toBe(false)
    expect(needsSelfAssessment()).toBe(true)
  })
})
