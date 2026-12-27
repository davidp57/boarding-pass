import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { files } from '@/content/__tests__/files'
import { fillCallsign, FLIGHTS } from '@/core/callsign'
import { APP_PHRASES } from '@/core/speech'

import {
  addAudioIndex,
  type AudioIndex,
  AudioPlaybackError,
  audioUrl,
  hasAudioIndex,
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

describe('addAudioIndex', () => {
  it('ajoute les textes d’un thème à ceux déjà là', () => {
    addAudioIndex({ voices: { 'en-US': { Hello: 'us-hello.mp3' } } })
    expect(audioUrl('Hello', 'en-US')).toBe('/audio/us-hello.mp3')
    expect(audioUrl("I'd like a room.", 'en-US')).toBe('/audio/us-room.mp3')
    expect(audioUrl("I'd like a room.", 'en-GB')).toBe('/audio/gb-room.mp3')
  })

  it('sans index à la construction, l’app garde la voix du navigateur', () => {
    setAudioIndex(null)
    addAudioIndex(null)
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

describe('index découpé à la construction', () => {
  const missing = (texts: readonly string[]) =>
    texts.flatMap((text) =>
      ['en-US', 'en-GB'].filter((a) => !audioUrl(text, a)).map((a) => `${a} ${text}`),
    )

  it('chaque thème porte les fichiers de tous ses textes, sans l’aide d’un autre', async () => {
    const { loaders } = await import('virtual:themes')
    expect(Object.keys(loaders).sort()).toEqual(files.map((file) => file.id))
    for (const { id } of files) {
      const { file, audio } = await loaders[id]!()
      setAudioIndex(audio)
      const texts = FLIGHTS.flatMap((flight) => themeSpeechKeys(fillCallsign(file, flight)))
      expect({ id, missing: missing(texts) }).toEqual({ id, missing: [] })
    }
  })

  it('le dictionnaire a tous les siens, mots communs avec un thème compris', async () => {
    setAudioIndex(null)
    await loadVocabularyAudioIndex()
    const { loadDictionary } = await import('@/content/dictionary')
    expect(missing(themeSpeechKeys(await loadDictionary()))).toEqual([])
  })

  it('les phrases de l’interface se lisent avant d’ouvrir un thème', async () => {
    const { default: app } = await import('virtual:audio-app')
    setAudioIndex(app)
    expect(missing(APP_PHRASES)).toEqual([])
    // Une phrase écrite en dur dans un écran, et qui a son fichier dans l'index du générateur, doit
    // être dans `APP_PHRASES` : sinon elle passerait à la voix du navigateur
    const all = Object.values(
      import.meta.glob<AudioIndex>('@content/audio-index.json', { import: 'default', eager: true }),
    )[0]!
    const sources = Object.values(
      import.meta.glob<string>('/src/**/*.vue', { query: '?raw', import: 'default', eager: true }),
    )
    const written = sources.flatMap((source) =>
      [
        ...source.matchAll(/<SpeakButton[^>]*?\stext="([^"]+)"/g),
        ...source.matchAll(/const PHRASE = '([^']+)'/g),
      ].map((match) => match[1]!),
    )
    expect(written).toEqual(expect.arrayContaining([...APP_PHRASES]))
    expect(written.filter((t) => all.voices['en-US']![t] && !APP_PHRASES.includes(t))).toEqual([])
  })
})
