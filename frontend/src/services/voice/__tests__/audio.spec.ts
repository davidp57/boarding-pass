import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  type AudioIndex,
  AudioPlaybackError,
  audioUrl,
  hasAudioIndex,
  loadAudioIndex,
  loadVocabularyAudioIndex,
  playAudio,
  resetAudioPlayer,
  setAudioIndex,
  setVocabularyAudioIndex,
  speechKey,
  START_TIMEOUT_MS,
  stopAudio,
  themeSpeechKeys,
} from '../audio'
import { FakeAudio } from './fakes'

const INDEX = {
  version: 1,
  generator: 'test',
  voices: {
    'en-US': { "I'd like a room.": 'us-room.mp3' },
    'en-GB': { "I'd like a room.": 'gb-room.mp3' },
  },
}

beforeEach(() => {
  FakeAudio.instances = []
  vi.stubGlobal('Audio', FakeAudio)
  setAudioIndex(INDEX)
})

afterEach(() => {
  resetAudioPlayer()
  setAudioIndex(null)
  setVocabularyAudioIndex(null)
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const player = () => FakeAudio.instances[0]!

describe('speechKey et audioUrl', () => {
  it('ouvre les trous et resserre les espaces, comme le générateur', () => {
    expect(speechKey("  I'd like [a  room].  ")).toBe("I'd like a room.")
  })

  it("trouve le fichier de l'accent demandé", () => {
    expect(audioUrl("I'd like [a room].", 'en-US')).toBe('/audio/us-room.mp3')
    expect(audioUrl("I'd like a room.", 'en-GB')).toBe('/audio/gb-room.mp3')
  })

  it('rend null sans fichier ou sans index', () => {
    expect(audioUrl('Unknown.', 'en-US')).toBeNull()
    setAudioIndex(null)
    expect(audioUrl("I'd like a room.", 'en-US')).toBeNull()
  })
})

describe('loadAudioIndex', () => {
  it("charge l'index fourni", async () => {
    setAudioIndex(null)
    expect(await loadAudioIndex(async () => INDEX)).toBe(true)
    expect(hasAudioIndex()).toBe(true)
  })

  it('reste sans index si le chargement échoue', async () => {
    expect(await loadAudioIndex(() => Promise.reject(new Error('hors ligne')))).toBe(false)
    expect(hasAudioIndex()).toBe(false)
  })
})

describe('index du dictionnaire', () => {
  const VOCABULARY = {
    version: 1,
    generator: 'test',
    voices: { 'en-US': { quid: 'us-quid.mp3', "I'd like a room.": 'autre.mp3' } },
  }

  it("complète l'index des thèmes, qui garde la priorité", async () => {
    expect(audioUrl('quid', 'en-US')).toBeNull()
    await loadVocabularyAudioIndex(async () => VOCABULARY)
    expect(audioUrl('quid', 'en-US')).toBe('/audio/us-quid.mp3')
    expect(audioUrl("I'd like a room.", 'en-US')).toBe('/audio/us-room.mp3')
  })

  it('un échec laisse la synthèse du navigateur, et se réessaie', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    await loadVocabularyAudioIndex(() => Promise.reject(new Error('hors ligne')))
    expect(audioUrl('quid', 'en-US')).toBeNull()
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
    await loadVocabularyAudioIndex(async () => VOCABULARY)
    expect(audioUrl('quid', 'en-US')).toBe('/audio/us-quid.mp3')
  })
})

describe('playAudio', () => {
  it('appelle play() tout de suite, sans attente (contrainte iOS)', () => {
    void playAudio('/audio/a.mp3')
    expect(player().plays).toEqual([{ src: '/audio/a.mp3', rate: 1 }])
  })

  it('règle la vitesse et préserve la hauteur de voix', () => {
    void playAudio('/audio/a.mp3', 0.7)
    expect(player().playbackRate).toBe(0.7)
    expect(player().defaultPlaybackRate).toBe(0.7)
    expect(player().preservesPitch).toBe(true)
  })

  it('se résout en fin de lecture', async () => {
    const done = playAudio('/audio/a.mp3')
    player().start()
    player().end()
    await expect(done).resolves.toBeUndefined()
  })

  it('un seul élément sert toutes les lectures', async () => {
    const first = playAudio('/audio/a.mp3')
    const second = playAudio('/audio/b.mp3')
    // La première, remplacée, se résout sans erreur
    await expect(first).resolves.toBeUndefined()
    player().end()
    await second
    expect(FakeAudio.instances).toHaveLength(1)
  })

  it("se résout à l'arrêt", async () => {
    const done = playAudio('/audio/a.mp3')
    stopAudio()
    await expect(done).resolves.toBeUndefined()
    expect(player().paused).toBe(true)
  })

  it('rejette sur un fichier illisible', async () => {
    const done = playAudio('/audio/a.mp3')
    player().fail()
    await expect(done).rejects.toBeInstanceOf(AudioPlaybackError)
  })

  it('rejette quand le navigateur refuse la lecture', async () => {
    FakeAudio.nextPlayError = new Error('NotAllowedError')
    await expect(playAudio('/audio/a.mp3')).rejects.toThrow('NotAllowedError')
  })

  it('rejette si la lecture ne démarre pas à temps', async () => {
    vi.useFakeTimers()
    const done = playAudio('/audio/a.mp3').catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(START_TIMEOUT_MS)
    expect(await done).toMatchObject({ code: 'timeout' })
  })

  it('se résout sur une pause imposée par le système (appel, verrouillage)', async () => {
    const done = playAudio('/audio/a.mp3')
    player().start()
    player().dispatchEvent(new Event('pause'))
    await expect(done).resolves.toBeUndefined()
  })

  it('ignore la pause de la lecture précédente, qui arrive avant le départ', async () => {
    vi.useFakeTimers()
    let settled = false
    void playAudio('/audio/b.mp3').finally(() => (settled = true))
    player().dispatchEvent(new Event('pause'))
    await vi.advanceTimersByTimeAsync(START_TIMEOUT_MS / 2)
    expect(settled).toBe(false)
  })

  it('ne rejette pas une lecture longue une fois démarrée', async () => {
    vi.useFakeTimers()
    const done = playAudio('/audio/a.mp3')
    player().start()
    await vi.advanceTimersByTimeAsync(START_TIMEOUT_MS * 3)
    player().end()
    await expect(done).resolves.toBeUndefined()
  })
})

describe('themeSpeechKeys', () => {
  it('rend chaque texte lu, dans l’ordre, sans doublon, trous ouverts', () => {
    const theme = {
      words: [{ en: 'hello', example: { en: 'Hello!', fr: 'Salut !' } }],
      dialogues: [{ lines: [{ en: 'I have [a room].', fr: '…' }, { en: 'hello' }] }],
      challenge: [{ en: 'Where?', hints: ['here'] }],
      slang: [{ short: 'gg', long: 'good game' }],
    }
    expect(themeSpeechKeys(theme)).toEqual([
      'hello',
      'Hello!',
      'I have a room.',
      'Where?',
      'here',
      'good game',
    ])
  })
})

describe('index réel des fichiers audio', () => {
  it('chaque texte lu des thèmes et du dictionnaire a son fichier, pour les deux accents', async () => {
    const { themes } = await import('@/content/themes')
    const real = Object.values(
      import.meta.glob<AudioIndex>('@content/audio-index.json', { import: 'default', eager: true }),
    )[0]!
    setAudioIndex(real)
    await loadVocabularyAudioIndex()
    const { loadDictionary } = await import('@/content/dictionary')
    const missing = [...themes, await loadDictionary()]
      .flatMap((content) => themeSpeechKeys(content))
      .flatMap((text) =>
        ['en-US', 'en-GB'].filter((a) => !audioUrl(text, a)).map((a) => `${a} ${text}`),
      )
    expect(missing).toEqual([])
  })
})
