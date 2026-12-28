import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ASR_MESSAGES,
  AsrError,
  detectVoiceSupport,
  isAsrAvailable,
  listen,
  listenAndMatch,
  isListeningOpen,
  listenAndScore,
  END_WAIT_MS,
  finishListening,
  LISTEN_TIMEOUT_MS,
  MAX_ALTERNATIVES,
  resetListening,
  SPEECH_END_GRACE_MS,
  START_TIMEOUT_MS,
  stopListening,
} from '../asr'
import { getVoiceState, needsSelfAssessment, resetVoiceState } from '../state'
import { FakeRecognition, FakeSynthesis, FakeUtterance } from './fakes'

beforeEach(() => {
  FakeRecognition.instances = []
  resetListening()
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

  it("laisse le navigateur conclure seul après le silence, puis l'arrête s'il traîne", async () => {
    vi.useFakeTimers()
    await withRecognition(listen, (r) => {
      r.onspeechend?.(new Event('speechend'))
      // Couper une écoute peut rendre sourde la suivante sur iOS : on laisse d'abord finir
      expect(r.stopped).toBe(false)
      vi.advanceTimersByTime(SPEECH_END_GRACE_MS)
      expect(r.stopped).toBe(true)
      r.final('hello')
    })
  })

  it('micro relâché : le navigateur conclut avec ce qu’il a entendu (`stop`, pas `abort`)', async () => {
    const result = await withRecognition(listen, (r) => {
      r.audioStart()
      r.interim('I have a')
      finishListening()
      expect(r.stopped).toBe(true)
      expect(r.aborted).toBe(false)
      r.final('I have a reservation')
    })
    expect(result).toEqual(['I have a reservation'])
  })

  it('micro relâché avant que le micro capte : l’écoute s’interrompt, sans échec', async () => {
    const pending = listenAndMatch('I have a reservation')
    await Promise.resolve()
    finishListening()
    await expect(pending).rejects.toMatchObject({ code: 'aborted' })
    expect(FakeRecognition.last.aborted).toBe(true)
    expect(getVoiceState().consecutiveFailures).toBe(0)
  })

  it("s'arrête tout de suite au silence avec un délai nul", async () => {
    await withRecognition(
      () => listen({ speechEndGraceMs: 0 }),
      (r) => {
        r.onspeechend?.(new Event('speechend'))
        expect(r.stopped).toBe(true)
        r.final('hello')
      },
    )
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
    expect(result).toMatchObject({ score: 1, ok: true, missing: [] })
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

describe('sur iOS : une écoute ne démarre pas avant la fin de la précédente', () => {
  beforeEach(() => {
    FakeRecognition.ios = true
  })
  afterEach(() => {
    FakeRecognition.ios = false
  })

  it('le double reproduit le défaut : une écoute lancée trop tôt ne reçoit rien', () => {
    const first = new FakeRecognition()
    first.start()
    first.abort()
    const second = new FakeRecognition()
    second.start()
    expect(second.deaf).toBe(true)
  })

  it('trois tentatives de suite sur le même mot, coupées par le délai, sont toutes entendues', async () => {
    vi.useFakeTimers()
    for (let turn = 1; turn <= 3; turn++) {
      const count = FakeRecognition.instances.length
      const pending = listenAndMatch('workout').catch((e: unknown) => e)
      await vi.advanceTimersByTimeAsync(0)
      // iOS émet le `end` de l'écoute coupée 300 ms plus tard : la nouvelle l'attend
      expect(FakeRecognition.instances).toHaveLength(turn > 1 ? count : count + 1)
      if (turn > 1) {
        await vi.advanceTimersByTimeAsync(300)
        FakeRecognition.last.end()
        await vi.advanceTimersByTimeAsync(0)
      }
      expect(FakeRecognition.instances).toHaveLength(count + 1)
      const recognition = FakeRecognition.last
      expect(recognition.deaf).toBe(false)
      recognition.audioStart()
      recognition.interim('workout')
      // Pas de résultat final : le délai coupe l'écoute, le texte provisoire compte
      await vi.advanceTimersByTimeAsync(LISTEN_TIMEOUT_MS)
      expect(await pending).toMatchObject({ ok: true })
      expect(isListeningOpen()).toBe(true)
    }
    expect(FakeRecognition.instances).toHaveLength(3)
  })

  it('démarre quand même si la précédente ne rend jamais le micro', async () => {
    vi.useFakeTimers()
    const first = listen().catch((e: unknown) => e)
    stopListening()
    expect(await first).toMatchObject({ code: 'aborted' })
    const second = listen()
    expect(FakeRecognition.instances).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(END_WAIT_MS)
    expect(FakeRecognition.instances).toHaveLength(2)
    FakeRecognition.last.ended = false
    FakeRecognition.last.deaf = false
    FakeRecognition.last.final('hello')
    await expect(second).resolves.toEqual(['hello'])
  })

  it("un arrêt pendant l'attente annule le départ", async () => {
    vi.useFakeTimers()
    void listen().catch(() => undefined)
    stopListening()
    const second = listen().catch((e: unknown) => e)
    stopListening()
    await vi.advanceTimersByTimeAsync(END_WAIT_MS)
    expect(await second).toMatchObject({ code: 'aborted' })
    expect(FakeRecognition.instances).toHaveLength(1)
  })

  it("dans le cas courant, l'écoute démarre tout de suite, dans le geste", async () => {
    const first = listen()
    FakeRecognition.last.final('hello')
    await first
    void listen().catch(() => undefined)
    expect(FakeRecognition.instances).toHaveLength(2)
    expect(FakeRecognition.last.started).toBe(true)
    stopListening()
  })

  it('arrête la lecture audio en cours avant d’ouvrir le micro', () => {
    const synth = globalThis.speechSynthesis as unknown as FakeSynthesis
    const before = synth.cancels
    void listen().catch(() => undefined)
    expect(synth.cancels).toBe(before + 1)
    stopListening()
  })
})
