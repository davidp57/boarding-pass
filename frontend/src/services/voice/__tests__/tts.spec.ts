import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  isAudioMissing,
  isTtsAvailable,
  loadVoices,
  pickVoice,
  SLOW_RATE,
  speak,
  speechGuardMs,
  stopSpeaking,
  TtsError,
  VOICES_TIMEOUT_MS,
} from '../tts'
import { resetAudioPlayer, setAudioIndex } from '../audio'
import { getVoiceState, resetVoiceState, setOffline } from '../state'
import { FakeAudio, FakeSynthesis, FakeUtterance, voice } from './fakes'

let synth: FakeSynthesis

beforeEach(() => {
  synth = new FakeSynthesis()
  vi.stubGlobal('speechSynthesis', synth)
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const us = voice('en-US', 'US voice')
const gb = voice('en-GB', 'UK voice')
const au = voice('en-AU', 'AU voice')
const fr = voice('fr-FR', 'FR voice', true)

describe('pickVoice', () => {
  it("prend la voix de l'accent demandé", () => {
    expect(pickVoice([fr, us, gb], 'en-GB')).toBe(gb)
    expect(pickVoice([fr, us, gb], 'en-US')).toBe(us)
  })

  it('lit les codes de langue Android (en_GB) et sans casse', () => {
    const android = voice('en_gb', 'Android UK')
    expect(pickVoice([us, android], 'en-GB')).toBe(android)
  })

  it("préfère la voix par défaut parmi celles de l'accent", () => {
    const other = voice('en-GB', 'UK voice 2')
    const preferred = voice('en-GB', 'UK voice 3', true)
    expect(pickVoice([other, preferred], 'en-GB')).toBe(preferred)
  })

  it("se replie sur n'importe quelle voix anglaise", () => {
    expect(pickVoice([fr, au], 'en-GB')).toBe(au)
    expect(pickVoice([fr, voice('en')], 'en-US')?.lang).toBe('en')
  })

  it("ne prend jamais une voix d'une autre langue", () => {
    expect(pickVoice([fr], 'en-US')).toBeNull()
    expect(pickVoice([], 'en-US')).toBeNull()
  })
})

describe('loadVoices', () => {
  it('rend tout de suite les voix déjà chargées', async () => {
    synth.voices = [us]
    expect(await loadVoices()).toEqual([us])
  })

  it('attend voiceschanged quand la liste est vide', async () => {
    const pending = loadVoices()
    synth.loadVoices([gb])
    expect(await pending).toEqual([gb])
  })

  it("abandonne l'attente après le délai maximal", async () => {
    vi.useFakeTimers()
    const pending = loadVoices()
    await vi.advanceTimersByTimeAsync(VOICES_TIMEOUT_MS)
    expect(await pending).toEqual([])
  })
})

describe('speak', () => {
  it('lit avec la voix du réglage, à vitesse normale', async () => {
    synth.voices = [us, gb]
    const done = speak('Hello!', { accent: 'en-GB' })
    await vi.waitFor(() => expect(synth.spoken).toHaveLength(1))
    const u = synth.spoken[0]!
    expect(u.text).toBe('Hello!')
    expect(u.voice).toBe(gb)
    expect(u.lang).toBe('en-GB')
    expect(u.rate).toBe(1)
    synth.finish()
    await expect(done).resolves.toBeUndefined()
  })

  it('lit plus lentement en vitesse lente', async () => {
    synth.voices = [us]
    const done = speak('Hello!', { accent: 'en-US', speed: 'slow' })
    await vi.waitFor(() => expect(synth.spoken).toHaveLength(1))
    expect(synth.spoken[0]!.rate).toBe(SLOW_RATE)
    synth.finish()
    await done
  })

  it("garde la langue de l'accent quand aucune voix anglaise n'existe", async () => {
    synth.voices = [fr]
    const done = speak('Hello!', { accent: 'en-GB' })
    await vi.waitFor(() => expect(synth.spoken).toHaveLength(1))
    expect(synth.spoken[0]!.voice).toBeNull()
    expect(synth.spoken[0]!.lang).toBe('en-GB')
    synth.finish()
    await done
  })

  it('ne se résout pas avant la fin de la lecture', async () => {
    synth.voices = [us]
    let resolved = false
    const done = speak('Hello!', { accent: 'en-US' }).then(() => (resolved = true))
    await vi.waitFor(() => expect(synth.spoken).toHaveLength(1))
    await Promise.resolve()
    expect(resolved).toBe(false)
    synth.finish()
    await done
    expect(resolved).toBe(true)
  })

  it('coupe la lecture en cours, dont la promesse se résout', async () => {
    synth.voices = [us]
    const first = speak('One', { accent: 'en-US' })
    await vi.waitFor(() => expect(synth.spoken).toHaveLength(1))
    const second = speak('Two', { accent: 'en-US' })
    await expect(first).resolves.toBeUndefined()
    await vi.waitFor(() => expect(synth.spoken).toHaveLength(2))
    synth.finish()
    await expect(second).resolves.toBeUndefined()
  })

  it('stopSpeaking arrête la lecture et résout sa promesse', async () => {
    synth.voices = [us]
    const done = speak('Hello!', { accent: 'en-US' })
    await vi.waitFor(() => expect(synth.spoken).toHaveLength(1))
    stopSpeaking()
    await expect(done).resolves.toBeUndefined()
  })

  it('ne lit pas une phrase remplacée pendant le chargement des voix', async () => {
    const first = speak('One', { accent: 'en-US' })
    const second = speak('Two', { accent: 'en-US' })
    synth.loadVoices([us])
    await first
    await vi.waitFor(() => expect(synth.spoken).toHaveLength(1))
    expect(synth.spoken[0]!.text).toBe('Two')
    synth.finish()
    await second
  })

  it('se résout quand le navigateur perd l’énoncé sans rien émettre', async () => {
    vi.useFakeTimers()
    synth.voices = [us]
    const done = speak('Hello!', { accent: 'en-US', speed: 'slow' })
    await vi.advanceTimersByTimeAsync(0)
    expect(synth.spoken).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(speechGuardMs('Hello!', SLOW_RATE))
    await expect(done).resolves.toBeUndefined()
  })

  it('rejette sur une vraie erreur de synthèse', async () => {
    synth.voices = [us]
    const done = speak('Hello!', { accent: 'en-US' })
    await vi.waitFor(() => expect(synth.spoken).toHaveLength(1))
    synth.fail('synthesis-failed')
    await expect(done).rejects.toBeInstanceOf(TtsError)
  })

  it("rejette avec un message français quand l'API manque", async () => {
    vi.unstubAllGlobals()
    vi.stubGlobal('speechSynthesis', undefined)
    expect(isTtsAvailable()).toBe(false)
    await expect(speak('Hello!', { accent: 'en-US' })).rejects.toThrow(/pas disponible/)
  })
})

describe('speak avec les fichiers audio', () => {
  const INDEX = {
    version: 1,
    generator: 'test',
    voices: { 'en-US': { 'Hello!': 'us-hello.mp3' }, 'en-GB': { 'Hello!': 'gb-hello.mp3' } },
  }
  const audio = () => FakeAudio.instances[0]!

  beforeEach(() => {
    FakeAudio.instances = []
    vi.stubGlobal('Audio', FakeAudio)
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(''))),
    )
    setAudioIndex(INDEX)
    synth.voices = [us, gb]
  })

  afterEach(() => {
    resetAudioPlayer()
    setAudioIndex(null)
  })

  it("joue le fichier de l'accent, dans le même tour que le geste", async () => {
    const done = speak('Hello!', { accent: 'en-GB' })
    // Rien n'a été attendu : play() est déjà parti
    expect(audio().plays).toEqual([{ src: '/audio/gb-hello.mp3', rate: 1 }])
    audio().end()
    await done
    expect(synth.spoken).toHaveLength(0)
  })

  it('règle la vitesse lente sur le fichier', async () => {
    const done = speak('Hello!', { accent: 'en-US', speed: 'slow' })
    expect(audio().plays[0]!.rate).toBe(SLOW_RATE)
    audio().end()
    await done
  })

  it('range le fichier en cache après la lecture', async () => {
    const done = speak('Hello!', { accent: 'en-US' })
    audio().end()
    await done
    expect(fetch).toHaveBeenCalledWith('/audio/us-hello.mp3')
  })

  it('prend la synthèse quand le texte n’a pas de fichier', async () => {
    const done = speak('Goodbye!', { accent: 'en-US' })
    await vi.waitFor(() => expect(synth.spoken).toHaveLength(1))
    synth.finish()
    await done
    expect(FakeAudio.instances).toHaveLength(0)
  })

  it('prend la synthèse quand le fichier est illisible', async () => {
    const done = speak('Hello!', { accent: 'en-US' })
    audio().fail()
    await vi.waitFor(() => expect(synth.spoken).toHaveLength(1))
    expect(synth.spoken[0]!.text).toBe('Hello!')
    synth.finish()
    await done
  })

  describe('sans réseau', () => {
    const url = '/audio/us-hello.mp3'
    const mp3 = () => new Response('mp3', { headers: { 'Content-Type': 'audio/mpeg' } })
    const store = (stored: boolean) =>
      vi.stubGlobal('caches', {
        open: async () => ({
          match: async (u: string) => (stored && u === url ? mp3() : undefined),
        }),
      })
    const cutOff = () => {
      vi.stubGlobal('navigator', { onLine: false })
      vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'))
    }
    beforeEach(() => store(false))
    afterEach(resetVoiceState)

    it('fichier absent : le dit tout de suite, sans attendre l’échec, ni passer par la synthèse', async () => {
      cutOff()
      const error = await speak('Hello!', { accent: 'en-US' }).catch((e: unknown) => e)
      expect(isAudioMissing(error)).toBe(true)
      expect(audio().paused).toBe(true)
      expect(synth.spoken).toHaveLength(0)
    })

    it('fichier téléchargé : il se lit', async () => {
      store(true)
      cutOff()
      const done = speak('Hello!', { accent: 'en-US' })
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(audio().paused).toBe(false)
      audio().end()
      await expect(done).resolves.toBeUndefined()
    })

    it('le navigateur se croit en ligne : le serveur tranche, et la fois d’après est immédiate', async () => {
      vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'))
      const first = speak('Hello!', { accent: 'en-US' })
      audio().fail()
      expect(isAudioMissing(await first.catch((e: unknown) => e))).toBe(true)
      expect(getVoiceState().offline).toBe(true)
      const second = await speak('Hello!', { accent: 'en-US' }).catch((e: unknown) => e)
      expect(isAudioMissing(second)).toBe(true)
    })

    it('réseau revenu sans que l’app le sache : la synthèse reprend son rôle', async () => {
      setOffline(true)
      const done = speak('Hello!', { accent: 'en-US' })
      audio().fail()
      await vi.waitFor(() => expect(synth.spoken).toHaveLength(1))
      synth.finish()
      await done
    })

    it('une autre lecture demandée entre-temps : la première se tait', async () => {
      cutOff()
      const first = speak('Hello!', { accent: 'en-US' })
      stopSpeaking()
      await expect(first).resolves.toBeUndefined()
    })
  })

  it("ne lance pas la synthèse d'une lecture arrêtée entre-temps", async () => {
    FakeAudio.nextPlayError = new Error('NotAllowedError')
    const done = speak('Hello!', { accent: 'en-US' })
    stopSpeaking()
    await done
    expect(synth.spoken).toHaveLength(0)
  })

  it('stopSpeaking arrête le fichier', async () => {
    const done = speak('Hello!', { accent: 'en-US' })
    stopSpeaking()
    await done
    expect(audio().paused).toBe(true)
  })
})
