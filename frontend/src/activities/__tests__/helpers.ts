// Montage des activités en test : store `game` espionné (aucun journal ouvert), profil
// minimal, voix simulées. Chaque fichier neutralise aussi les confettis et les sons avec
// `vi.mock` : jsdom n'a ni canvas ni audio.

import { mount, type DOMWrapper, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { vi, type Mock } from 'vitest'
import type { Component } from 'vue'

import type { Genre } from '@/core/state'
import type { Profile } from '@/services/api'
import {
  FakeAudioContext,
  FakeMediaRecorder,
  FakeRecognition,
  FakeStream,
  FakeSynthesis,
  FakeUtterance,
  memoryStorage,
} from '@/services/voice/__tests__/fakes'
import { detectVoiceSupport, resetListening } from '@/services/voice/asr'
import { resetMicHold } from '@/services/voice/recorder'
import { resetVoiceState } from '@/services/voice/state'
import { useGameStore } from '@/stores/game'
import { useProfileStore } from '@/stores/profile'
import type { Theme } from '@/core/levels'

export interface Mounted {
  wrapper: VueWrapper
  record: Mock
}

/** Événements enregistrés, sous la forme `[type, payload]`. */
export function recorded(record: Mock): [string, unknown][] {
  return record.mock.calls.map(([type, payload]) => [type as string, payload])
}

export function mountActivity(
  component: Component,
  props: Record<string, unknown>,
  { genre = 'f' as Genre } = {},
): Mounted {
  const pinia = createPinia()
  setActivePinia(pinia)
  useProfileStore().profile = { genre, voice: 'en-US', slowSpeech: false } as Profile
  const game = useGameStore()
  const record = vi.fn().mockResolvedValue(undefined)
  game.record = record as typeof game.record
  const wrapper = mount(component, {
    props: props as never,
    global: { plugins: [pinia] },
    attachTo: document.body,
  })
  return { wrapper, record }
}

/** Le navigateur sait écouter : la reconnaissance est simulée. */
export function withRecognition(): void {
  FakeRecognition.instances = []
  resetListening()
  resetVoiceState()
  withServer()
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
}

/** Serveur joignable : sinon, un audio que jsdom ne sait pas lire passerait pour « hors ligne ». */
function withServer(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}')),
  )
}

/** Navigateur sans reconnaissance : « Je l'ai dit » s'affiche d'emblée. */
export interface ServerVoice {
  /** Ouverture du micro, comptée. */
  getUserMedia: Mock
  /** Répond à la dernière requête de reconnaissance envoyée au serveur. */
  respond: (alternatives: string[]) => void
}

/**
 * Reconnaissance par le serveur, comme sur iPhone : Safari d'iOS, enregistreur, micro et
 * `fetch` simulés. Tout reste muet (synthèse vocale remplacée par un double).
 */
export function withServerRecognition(): ServerVoice {
  FakeRecognition.instances = []
  resetMicHold()
  resetListening()
  resetVoiceState()
  vi.stubGlobal('speechSynthesis', new FakeSynthesis())
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
  vi.stubGlobal('AudioContext', FakeAudioContext)
  const getUserMedia = vi.fn(async () => new FakeStream())
  vi.stubGlobal('navigator', {
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1',
    mediaDevices: { getUserMedia },
  })
  let pending: ((response: Response) => void) | null = null
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      String(url).includes('/api/asr')
        ? new Promise<Response>((resolve) => (pending = resolve))
        : Promise.resolve(new Response('{}')),
    ),
  )
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:moi')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  detectVoiceSupport()
  return {
    getUserMedia,
    respond: (alternatives) => {
      pending?.(new Response(JSON.stringify({ alternatives }), { status: 200 }))
      pending = null
    },
  }
}

export function withoutRecognition(): void {
  resetVoiceState()
  vi.stubGlobal('webkitSpeechRecognition', undefined)
  vi.stubGlobal('SpeechRecognition', undefined)
}

/** Boutons dont le texte est exactement `text`. */
export function buttons(wrapper: VueWrapper, text: string): DOMWrapper<HTMLButtonElement>[] {
  return wrapper.findAll<HTMLButtonElement>('button').filter((b) => b.text() === text)
}

/** Petit thème de test : six mots dont deux de même sens une fois accordés, un dialogue. */
export const THEME = {
  schemaVersion: 1,
  id: 'test-theme',
  title: 'Thème de test',
  emoji: '🧪',
  level: 'beginner',
  tags: [],
  words: [
    word('hello', 'hello', 'bonjour'),
    word('hi', 'hi', 'bonjour'),
    word('ready', 'ready', '{prêt|prête|prêt·e}'),
    word('key', 'key', 'clé'),
    word('room', 'room', 'chambre'),
    word('map', 'map', 'plan'),
  ],
  dialogues: [
    {
      id: 'desk',
      title: 'À la réception',
      setting: 'Un hôtel',
      roles: [
        { id: 'clerk', name: 'Clerk' },
        { id: 'you', learner: true },
      ],
      lines: [
        {
          id: 'l1',
          role: 'clerk',
          en: '[Hello]! Your [room] is ready.',
          fr: 'Bonjour ! Votre chambre est prête.',
        },
        { id: 'l2', role: 'you', en: 'Can I have the [key]?', fr: 'Je peux avoir la clé ?' },
        { id: 'l3', role: 'clerk', en: 'Here is your [key].', fr: 'Voici votre clé.' },
        { id: 'l4', role: 'you', en: 'I am [ready]!', fr: 'Je suis {prêt|prête|prêt·e} !' },
      ],
    },
  ],
  challenge: [],
  missions: [],
} as unknown as Theme

function word(id: string, en: string, fr: string) {
  return { id, kind: 'word', en, fr, pron: en, example: { en: `${en}!`, fr: `${fr} !` } }
}
