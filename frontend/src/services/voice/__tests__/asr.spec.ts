import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ASR_MESSAGES,
  AsrError,
  detectVoiceSupport,
  isAsrAvailable,
  listen,
  listenAndMatch,
  listenAndScore,
  LISTEN_TIMEOUT_MS,
  MAX_ALTERNATIVES,
  START_TIMEOUT_MS,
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

  it("prévient quand l'apprenant s'est tu, avant le résultat", async () => {
    const onSpeechEnd = vi.fn()
    await withRecognition(
      () => listen({ onSpeechEnd }),
      (r) => {
        r.onspeechend?.(new Event('speechend'))
        expect(onSpeechEnd).toHaveBeenCalledOnce()
        r.final('hello')
      },
    )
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
    r.audioStart()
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
    r.audioStart()
    await vi.advanceTimersByTimeAsync(500)
    expect((await pending).code).toBe('timeout')
  })

  it("ne compte pas le temps de la demande d'autorisation du micro", async () => {
    vi.useFakeTimers()
    const pending = listen()
    const r = FakeRecognition.last
    await vi.advanceTimersByTimeAsync(LISTEN_TIMEOUT_MS * 2)
    expect(r.aborted).toBe(false)
    r.audioStart()
    await vi.advanceTimersByTimeAsync(LISTEN_TIMEOUT_MS - 1)
    r.final('hello')
    await expect(pending).resolves.toEqual(['hello'])
  })

  it('abandonne si le micro ne capte jamais', async () => {
    vi.useFakeTimers()
    const pending = listen().catch((e) => e)
    await vi.advanceTimersByTimeAsync(START_TIMEOUT_MS)
    expect((await pending).code).toBe('timeout')
  })

  it('prend le dernier texte provisoire quand aucun résultat final ne vient', async () => {
    const alternatives = await withRecognition(
      () => listen({ onInterim: () => {} }),
      (r) => {
        r.interim('I would like')
        r.interim('I would like a coffee')
        r.end()
      },
    )
    expect(alternatives).toEqual(['I would like a coffee'])
  })

  it('prend aussi le texte provisoire quand le délai coupe la phrase', async () => {
    vi.useFakeTimers()
    const pending = listen({ onInterim: () => {}, timeoutMs: 500 })
    const r = FakeRecognition.last
    r.audioStart()
    r.interim('hello')
    await vi.advanceTimersByTimeAsync(500)
    await expect(pending).resolves.toEqual(['hello'])
  })

  it("ignore le texte provisoire d'une écoute interrompue", async () => {
    const pending = listen({ onInterim: () => {} }).catch((e) => e)
    FakeRecognition.last.interim('hello')
    stopListening()
    expect((await pending).code).toBe('aborted')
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

  it("stopListening conclut même quand le navigateur n'émet pas de fin", async () => {
    vi.useFakeTimers()
    const pending = listen({ onInterim: () => {} })
    const recognition = FakeRecognition.last
    recognition.abort = () => {
      recognition.aborted = true
    }
    recognition.audioStart()
    recognition.interim('I have')
    stopListening()
    await expect(pending).rejects.toMatchObject({ code: 'aborted' })
    // Le délai maximal ne relance rien après coup
    vi.advanceTimersByTime(LISTEN_TIMEOUT_MS * 2)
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

  it('un silence compte comme un échec', async () => {
    await withRecognition(
      () => listenAndMatch(expected),
      (r) => r.error('no-speech'),
    ).catch(() => {})
    expect(getVoiceState().consecutiveFailures).toBe(1)
    expect(needsSelfAssessment()).toBe(false)
  })

  it('sans réseau, le repli s’affiche tout de suite ; une réussite le retire', async () => {
    await withRecognition(
      () => listenAndMatch(expected),
      (r) => r.error('network'),
    ).catch(() => {})
    expect(getVoiceState()).toMatchObject({ networkError: true, lastError: ASR_MESSAGES.network })
    expect(needsSelfAssessment()).toBe(true)
    await withRecognition(
      () => listenAndMatch(expected),
      (r) => r.final('I would like a coffee please'),
    )
    expect(needsSelfAssessment()).toBe(false)
  })

  it("sans API, l'état passe au repli", async () => {
    vi.stubGlobal('webkitSpeechRecognition', undefined)
    await expect(listenAndMatch(expected)).rejects.toMatchObject({ code: 'unavailable' })
    expect(getVoiceState().asrAvailable).toBe(false)
    expect(needsSelfAssessment()).toBe(true)
  })
})

describe('listenAndScore', () => {
  // Juge qui accepte toute réponse contenant « coffee »
  const scorer = {
    key: 'coffee-question',
    score: (alternatives: string[]) => ({ ok: alternatives.some((a) => a.includes('coffee')) }),
    retryMessage: 'Parle de café.',
  }

  it('rend le résultat du juge, sur toutes les alternatives', async () => {
    const result = await withRecognition(
      () => listenAndScore(scorer),
      (r) => r.final('a toffee', 'a coffee'),
    )
    expect(result).toEqual({ ok: true })
    expect(getVoiceState().consecutiveFailures).toBe(0)
  })

  it("compte les échecs par clé, et propose « Je l'ai dit » après deux échecs", async () => {
    await withRecognition(
      () => listenAndScore(scorer),
      (r) => r.final('tea'),
    )
    expect(getVoiceState()).toMatchObject({ consecutiveFailures: 1, lastError: 'Parle de café.' })
    await withRecognition(
      () => listenAndScore(scorer),
      (r) => r.error('no-speech'),
    ).catch(() => {})
    expect(needsSelfAssessment()).toBe(true)

    // Une autre clé repart de zéro
    await withRecognition(
      () => listenAndScore({ ...scorer, key: 'other' }),
      (r) => r.final('tea'),
    )
    expect(getVoiceState().consecutiveFailures).toBe(1)
  })

  it("une écoute interrompue ne compte pas d'échec", async () => {
    const pending = listenAndScore(scorer)
    stopListening()
    await expect(pending).rejects.toMatchObject({ code: 'aborted' })
    expect(getVoiceState().consecutiveFailures).toBe(0)
  })
})
