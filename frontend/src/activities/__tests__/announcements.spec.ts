// Ce qu'un lecteur d'écran entend après une réponse, activité par activité : une seule annonce, dans
// une zone qui existait avant la réponse et qui reste quand l'écran change.
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ANNOUNCE_DELAY_MS, announcement } from '@/components/ui/announcer'
import LiveAnnouncer from '@/components/ui/LiveAnnouncer.vue'
import '@/content/__tests__/loaded'
import { getTheme } from '@/content/themes'
import { utterance } from '@/core/sentence'
import {
  FakeRecognition,
  FakeSynthesis,
  FakeUtterance,
  voice,
} from '@/services/voice/__tests__/fakes'

import {
  CouchMission,
  GameChat,
  GapDialogue,
  ListeningQuiz,
  PlayScene,
  QuestionChain,
  RpgQuest,
  Shadowing,
  SpeedPhrase,
  WordCards,
} from '..'
import { buttons, mountActivity, THEME, withoutRecognition, withRecognition } from './helpers'

vi.mock('@/components/ui/confetti', () => ({ celebrate: vi.fn() }))
vi.mock('@/components/ui/sounds', () => ({
  useSounds: () => ({ play: vi.fn() }),
  playSound: vi.fn(),
}))

const DIABLO = getTheme('diablo4-coop', {})!
const TRAVEL = getTheme('travel-airport-hotel', {})!

let announcer: VueWrapper
let zone: HTMLElement
let observer: MutationObserver
/** Textes écrits dans la zone, dans l'ordre : ce que le lecteur d'écran dit. */
let heard: string[]

beforeEach(() => {
  vi.useFakeTimers()
  announcement.value = []
  announcer = mount(LiveAnnouncer, { attachTo: document.body })
  zone = document.querySelector<HTMLElement>('[role="status"]')!
  heard = []
  observer = new MutationObserver(() => {
    const text = zone.textContent!.replace(/\s+/g, ' ').trim()
    if (text) heard.push(text)
  })
  observer.observe(zone, { childList: true, characterData: true, subtree: true })
  withRecognition()
})
afterEach(() => {
  observer.disconnect()
  announcer.unmount()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

const settle = async (ms = ANNOUNCE_DELAY_MS) => {
  await flushPromises()
  await vi.advanceTimersByTimeAsync(ms)
  await flushPromises()
}

/** Dit `text` au micro ; rend ce qui s'est annoncé depuis, « Parle ! » mis à part. */
async function say(wrapper: VueWrapper, text: string): Promise<string[]> {
  heard = []
  await wrapper.get('.mic').trigger('click')
  FakeRecognition.last.final(text)
  await settle()
  // La zone est toujours la même, et toujours dans la page
  expect(document.querySelectorAll('[role="status"]')).toHaveLength(1)
  expect(zone.isConnected).toBe(true)
  return heard
}

/** Une voix muette qui se termine tout de suite : la scène avance comme avec la synthèse. */
function silentVoice(): void {
  const synth = new FakeSynthesis()
  synth.voices = [voice('en-US', 'US', true)]
  vi.stubGlobal('speechSynthesis', synth)
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
  const speak = synth.speak.bind(synth)
  synth.speak = (utterance) => {
    speak(utterance)
    setTimeout(() => synth.finish(), 10)
  }
}

describe('annonce du résultat, activité par activité', () => {
  it('Mots : raté, puis juste', async () => {
    const { wrapper } = mountActivity(WordCards, { theme: THEME, words: THEME.words.slice(2, 4) })
    expect(await say(wrapper, 'banana')).toEqual([
      expect.stringMatching(/^Presque ! .*Réessaie\. J'ai entendu : banana$/),
    ])
    expect(await say(wrapper, 'ready!')).toEqual(['Parfait !'])
  })

  it('Mots : deux réussites de suite sont annoncées toutes les deux', async () => {
    const { wrapper } = mountActivity(WordCards, { theme: THEME, words: THEME.words.slice(2, 4) })
    await say(wrapper, 'ready!')
    await buttons(wrapper, 'Mot suivant')[0]!.trigger('click')
    expect(await say(wrapper, 'key!')).toEqual(['Parfait !'])
  })

  it("Quiz d'écoute : juste, puis faux avec la bonne réponse", async () => {
    const { wrapper } = mountActivity(ListeningQuiz, { theme: THEME, count: 2, seed: 's' })
    const meaning = () => {
      const id = wrapper.get('[data-word]').attributes('data-word')
      return { hello: 'bonjour', hi: 'bonjour', ready: 'prête' }[id!] ?? wordFr(id!)
    }
    for (const right of [true, false]) {
      heard = []
      const answer = meaning()
      const option = wrapper.findAll('.option').find((o) => (o.text() === answer) === right)!
      await option.trigger('click')
      await settle()
      expect(heard).toEqual([
        right ? `Juste : « ${answer} ».` : `Faux. La bonne réponse : « ${answer} ».`,
      ])
      await buttons(wrapper, right ? 'Suivant' : 'Terminer')[0]!.trigger('click')
    }
  })

  it('Quiz inverse : « Je l’ai dit » donne la bonne réponse, en anglais', async () => {
    withoutRecognition()
    const { wrapper } = mountActivity(ListeningQuiz, {
      theme: THEME,
      count: 1,
      seed: 'r',
      reverse: true,
    })
    const word = THEME.words.find(
      (w) => w.id === wrapper.get('[data-word]').attributes('data-word'),
    )!
    await wrapper.get('.said').trigger('click')
    await settle()
    expect(heard).toEqual([`C'est noté. La bonne réponse : ${utterance(word).text}`])
    expect(zone.querySelector('[lang="en"]')!.textContent).toBe(utterance(word).text)
  })

  it('Dialogue à trous : les trous faux, puis tout juste', async () => {
    const { wrapper } = mountActivity(GapDialogue, {
      theme: THEME,
      dialogue: THEME.dialogues[0]!,
      seed: 's',
    })
    const fill = async (...texts: string[]) => {
      for (const text of texts)
        await wrapper
          .findAll('.token')
          .find((t) => t.text().startsWith(text))!
          .trigger('click')
      heard = []
      await buttons(wrapper, 'Vérifier')[0]!.trigger('click')
      await settle()
    }
    await fill('room', 'Hello', 'key', 'key', 'ready')
    expect(heard).toEqual(['2 trous faux sur 5 : 1, 2. Touche un trou faux pour le vider.'])
    await wrapper.get('[data-gap="l1:0"]').trigger('click')
    await wrapper.get('[data-gap="l1:1"]').trigger('click')
    await fill('Hello', 'room')
    expect(heard).toEqual(['Tout est juste ! Relis tes répliques à voix haute.'])
  })

  it("Scène : la réplique jugée, puis le tour de l'apprenant ; l'autre rôle reste à la voix", async () => {
    silentVoice()
    const { wrapper } = mountActivity(PlayScene, { theme: THEME, dialogue: THEME.dialogues[0]! })
    await buttons(wrapper, 'Jouer la scène')[0]!.trigger('click')
    await settle(2_000)
    expect(heard).toEqual(['À toi : Can I have the key? Je peux avoir la clé ?'])
    expect(await say(wrapper, 'can I have the key')).toEqual(['Parfait !'])
    heard = []
    await settle(3_000)
    expect(heard).toEqual(['À toi : I am ready! Je suis prête !'])
    expect(wrapper.findAll('[aria-live]')).toHaveLength(0)
  })

  it("Scène : sans voix pour la lire, la réplique de l'autre s'annonce", async () => {
    const { wrapper } = mountActivity(PlayScene, { theme: THEME, dialogue: THEME.dialogues[0]! })
    await buttons(wrapper, 'Jouer la scène')[0]!.trigger('click')
    await settle()
    expect(heard).toEqual(['Hello! Your room is ready.'])
  })

  it('Chaîne : un échec donne la réponse modèle', async () => {
    const chain = TRAVEL.chains![0]!
    const { wrapper } = mountActivity(QuestionChain, { theme: TRAVEL, chain })
    await settle()
    const sample = chain.steps[0]!.reply.sample.en
    expect(await say(wrapper, 'banana')).toEqual([
      `Presque ! Tu peux dire : ${sample} Oui, c'est la première fois.`,
    ])
    expect(await say(wrapper, sample)).toEqual(['Parfait ! Réponse comprise.'])
  })

  it('Chat de jeu : à qui répondre, puis la réponse jugée', async () => {
    silentVoice()
    const chat = DIABLO.chats![0]!
    const { wrapper } = mountActivity(GameChat, { theme: DIABLO, chat })
    await buttons(wrapper, 'Rejoindre le groupe')[0]!.trigger('click')
    await settle(20_000)
    const sample = wrapper.get('.sample').text()
    expect(heard).toEqual([expect.stringMatching(/^Réponds à .+, par exemple : /)])
    expect(await say(wrapper, sample)).toEqual(['Parfait ! Message envoyé.'])
  })

  it('Quête : la réplique choisie, puis la fin', async () => {
    silentVoice()
    const dialogue = DIABLO.dialogues.find((d) => d.id === 'village-cellar')!
    const { wrapper } = mountActivity(RpgQuest, { theme: DIABLO, dialogue })
    await buttons(wrapper, 'Commencer la quête')[0]!.trigger('click')
    await settle(2_000)
    expect(heard).toEqual(['À toi : dis une des répliques proposées.'])
    expect(await say(wrapper, 'what monster')).toEqual(['Parfait ! Réplique choisie.'])
    await settle(3_000)
    await say(wrapper, "I don't like spiders")
    heard = []
    await settle(3_000)
    expect(heard).toEqual(["Nouvelle fin découverte : La cave reste fermée, et l'araignée avec."])
  })

  it('Quête sans micro : « Je l’ai dit » demande de toucher la réplique', async () => {
    withoutRecognition()
    silentVoice()
    const dialogue = DIABLO.dialogues.find((d) => d.id === 'village-cellar')!
    const { wrapper } = mountActivity(RpgQuest, { theme: DIABLO, dialogue })
    await buttons(wrapper, 'Commencer la quête')[0]!.trigger('click')
    await settle(2_000)
    heard = []
    await wrapper.get('.said').trigger('click')
    await settle()
    expect(heard).toEqual(['Touche la réplique que tu as dite.'])
    heard = []
    await wrapper.get('button.spoke').trigger('click')
    await settle()
    expect(heard).toEqual(["C'est noté."])
  })

  it('Phrase la plus rapide : le temps, une seule fois', async () => {
    const { wrapper } = mountActivity(SpeedPhrase, { theme: TRAVEL, seed: 'seed' })
    await buttons(wrapper, 'Go !')[0]!.trigger('click')
    await vi.advanceTimersByTimeAsync(3_000)
    const id = wrapper.get('[data-word]').attributes('data-word')
    const text = utterance(TRAVEL.words.find((w) => w.id === id)!).text
    expect(await say(wrapper, text)).toEqual([
      expect.stringMatching(/^Premier temps établi : 3[,.]\d+/),
    ])
  })

  it('Shadowing : la phrase dite seule', async () => {
    silentVoice()
    const { wrapper } = mountActivity(Shadowing, { theme: TRAVEL, count: 1, seed: 's' })
    await settle(5_000)
    const id = wrapper.get('[data-word]').attributes('data-word')
    const text = utterance(TRAVEL.words.find((w) => w.id === id)!).text
    expect(await say(wrapper, text)).toEqual(['Parfait !'])
  })

  it('Mission canapé : la phrase révisée', async () => {
    withoutRecognition()
    const { wrapper } = mountActivity(CouchMission, { theme: DIABLO })
    await buttons(wrapper, 'Réviser la carte')[0]!.trigger('click')
    await wrapper.get('.said').trigger('click')
    await settle()
    expect(heard).toEqual(["C'est noté."])
  })
})

function wordFr(id: string): string {
  return THEME.words.find((w) => w.id === id)!.fr
}
