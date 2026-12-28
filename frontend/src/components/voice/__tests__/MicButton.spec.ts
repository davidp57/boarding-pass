import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { detectVoiceSupport, LISTEN_TIMEOUT_MS, resetListening } from '@/services/voice/asr'
import { resetLevelMeter } from '@/services/voice/level'
import { resetAudioPlayer } from '@/services/voice/audio'
import {
  hasKeptStream,
  MAX_RECORDING_MS,
  openTrackCount,
  resetMicHold,
  STOP_TIMEOUT_MS,
} from '@/services/voice/recorder'
import { getVoiceState, recordRecordingConflict, resetVoiceState } from '@/services/voice/state'
import {
  FakeAudio,
  FakeAudioContext,
  FakeMediaRecorder,
  FakeRecognition,
  FakeStream,
  FakeSynthesis,
  FakeUtterance,
  memoryStorage,
  voice,
} from '@/services/voice/__tests__/fakes'

import type { Profile } from '@/services/api'
import { useProfileStore } from '@/stores/profile'

import { ANNOUNCE_DELAY_MS, announcement } from '@/components/ui/announcer'
import MicButton from '../MicButton.vue'

// Les bruitages passeraient par le double d'AudioContext du mode serveur : ils restent muets ici
vi.mock('@/components/ui/sounds', () => ({ useSounds: () => ({ play: vi.fn() }) }))

const EXPECTED = 'I have a reservation'

function mountMic() {
  const pinia = createPinia()
  setActivePinia(pinia)
  return mount(MicButton, { props: { expected: EXPECTED }, global: { plugins: [pinia] } })
}

beforeEach(() => {
  FakeRecognition.instances = []
  resetMicHold()
  resetListening()
  resetVoiceState()
  vi.stubGlobal('speechSynthesis', new FakeSynthesis())
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
})

afterEach(() => vi.unstubAllGlobals())

describe('MicButton avec la reconnaissance vocale', () => {
  beforeEach(() => vi.stubGlobal('webkitSpeechRecognition', FakeRecognition))

  it('écoute, analyse, puis annonce la réussite et émet le résultat', async () => {
    const wrapper = mountMic()
    expect(wrapper.text()).not.toContain("Je l'ai dit")
    await wrapper.get('.mic').trigger('click')
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('listen')

    FakeRecognition.last.onspeechend?.(new Event('speechend'))
    await flushPromises()
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('analyse')

    FakeRecognition.last.final('I have a reservation')
    await flushPromises()
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('ok')
    expect(wrapper.text()).toContain('Parfait !')
    expect(wrapper.emitted('result')?.[0]?.[0]).toMatchObject({ ok: true })
  })

  it("annonce les mots manquants, puis propose « Je l'ai dit » après deux échecs", async () => {
    const wrapper = mountMic()
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final('I have')
    await flushPromises()
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('retry')
    expect(wrapper.text()).toContain('Il manquait «\u00a0a reservation\u00a0». Réessaie.')
    expect(wrapper.text()).not.toContain("Je l'ai dit")

    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final('hello')
    await flushPromises()
    const said = wrapper.get('.said')
    await said.trigger('click')
    expect(wrapper.emitted('said')).toHaveLength(1)
  })

  it('un micro refusé affiche le message et le repli tout de suite', async () => {
    const wrapper = mountMic()
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.error('not-allowed')
    await flushPromises()
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('error')
    expect(wrapper.text()).toContain('Le micro est refusé')
    expect(wrapper.find('.said').exists()).toBe(true)
  })

  it("un second appui arrête l'écoute sans compter d'échec", async () => {
    const wrapper = mountMic()
    await wrapper.get('.mic').trigger('click')
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    expect(FakeRecognition.last.aborted).toBe(true)
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('idle')
  })

  it("une nouvelle phrase repart de zéro échec : pas de « Je l'ai dit » d'emblée", async () => {
    const wrapper = mountMic()
    for (const said of ['hello', 'goodbye']) {
      await wrapper.get('.mic').trigger('click')
      FakeRecognition.last.final(said)
      await flushPromises()
    }
    expect(wrapper.find('.said').exists()).toBe(true)
    await wrapper.setProps({ expected: 'Two nights' })
    expect(wrapper.find('.said').exists()).toBe(false)
  })

  it('une nouvelle phrase remet le bouton au départ', async () => {
    const wrapper = mountMic()
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final('I have a reservation')
    await flushPromises()
    await wrapper.setProps({ expected: 'Two nights' })
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('idle')
  })
})

describe('MicButton sans reconnaissance vocale', () => {
  it("désactive le micro et propose « Je l'ai dit » d'emblée", async () => {
    const wrapper = mountMic()
    expect(wrapper.get('.mic').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('Ce navigateur ne sait pas écouter')
    await wrapper.get('.said').trigger('click')
    expect(wrapper.emitted('said')).toHaveLength(1)
  })
})

describe('MicButton : bouton suivant et réécoute', () => {
  let getUserMedia: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
    FakeAudio.instances = []
    vi.stubGlobal('Audio', FakeAudio)
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
    getUserMedia = vi.fn(async () => new FakeStream())
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:moi')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  })

  afterEach(() => {
    resetAudioPlayer()
    vi.restoreAllMocks()
  })

  async function attempt(wrapper: ReturnType<typeof mountMic>, heard: string) {
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    FakeRecognition.last.final(heard)
    await flushPromises()
  }

  it('avec `next`, le bouton suivant prend la place du micro, qui glisse sur le côté', async () => {
    const wrapper = mountMic()
    expect(wrapper.find('.next').exists()).toBe(false)
    await wrapper.setProps({ next: 'Mot suivant' })
    expect(wrapper.get('.mic-zone').classes()).toContain('mic-zone--next')
    expect(wrapper.get('.next').text()).toBe('Mot suivant')
    expect(wrapper.get('.mic').attributes('aria-label')).toBe('Redire la phrase')
    await wrapper.get('.next').trigger('click')
    expect(wrapper.emitted('next')).toHaveLength(1)
  })

  it('« Je l’ai dit » laisse la place au bouton suivant', async () => {
    const wrapper = mountMic()
    await attempt(wrapper, 'hello')
    await attempt(wrapper, 'hello')
    expect(wrapper.find('.said').exists()).toBe(true)
    await wrapper.setProps({ next: 'Suivant' })
    expect(wrapper.find('.said').exists()).toBe(false)
  })

  it('enregistre pendant l’écoute, puis « Moi » rejoue et « Modèle » lit la phrase', async () => {
    const wrapper = mountMic()
    expect(wrapper.find('.compare').exists()).toBe(false)
    await attempt(wrapper, 'I have a reservation')
    expect(getUserMedia).toHaveBeenCalledTimes(1)
    const [me, model] = wrapper.findAll('.cmp')
    expect(me!.text()).toBe('Moi')
    expect(model!.text()).toBe('Modèle')

    await me!.trigger('click')
    expect(FakeAudio.instances[0]!.plays).toEqual([{ src: 'blob:moi', rate: 1 }])
    FakeAudio.instances[0]!.end()
    await flushPromises()

    // Aucun fichier audio ici : « Modèle » passe par la synthèse (muette)
    const synth = globalThis.speechSynthesis as unknown as FakeSynthesis
    synth.voices = [voice('en-US')]
    await model!.trigger('click')
    await flushPromises()
    expect(synth.spoken[synth.spoken.length - 1]?.text).toBe(EXPECTED)
  })

  it('un modèle vide masque « Modèle » (réponse à trouver)', async () => {
    const wrapper = mountMic()
    await wrapper.setProps({ model: '' })
    await attempt(wrapper, 'hello')
    expect(wrapper.findAll('.cmp').map((b) => b.text())).toEqual(['Moi'])
  })

  it('sans enregistrement possible, pas de comparaison', async () => {
    vi.stubGlobal('MediaRecorder', undefined)
    const wrapper = mountMic()
    await attempt(wrapper, 'I have a reservation')
    expect(wrapper.find('.compare').exists()).toBe(false)
  })

  it('avec un juge, pas de « Modèle » sauf modèle donné', async () => {
    const wrapper = mountMic()
    await wrapper.setProps({ judge: () => ({ ok: true, score: 1, missing: [], heard: [] }) })
    await attempt(wrapper, 'anything')
    expect(wrapper.findAll('.cmp')).toHaveLength(1)
    await wrapper.setProps({ model: 'A sample answer.' })
    expect(wrapper.findAll('.cmp')).toHaveLength(2)
  })

  it("micro « absent » pendant l'enregistrement : le micro n'enregistre plus que la voix", async () => {
    const wrapper = mountMic()
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    FakeRecognition.last.error('audio-capture')
    await flushPromises()
    expect(getVoiceState().recordingConflict).toBe(true)
    expect(wrapper.find('.said').exists()).toBe(true)

    // Tentative suivante : enregistrement seul, un appui pour commencer, un pour arrêter
    const listens = FakeRecognition.instances.length
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    expect(FakeRecognition.instances).toHaveLength(listens)
    expect(wrapper.text()).toContain('Parle !')
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('recorded')
    expect(wrapper.find('.compare').exists()).toBe(true)
  })

  it("« Je l'ai dit » pendant l'enregistrement : l'annonce ne redemande pas de le toucher", async () => {
    recordRecordingConflict()
    const wrapper = mountMic()
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    await wrapper.get('.said').trigger('click')
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, ANNOUNCE_DELAY_MS + 20))
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('recorded')
    expect(announcement.value).toEqual(["C'est noté."])
  })

  it('la durée maximale coupe le micro : l’écran passe à la réécoute', async () => {
    recordRecordingConflict()
    const wrapper = mountMic()
    vi.useFakeTimers()
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Parle !')
    await vi.advanceTimersByTimeAsync(MAX_RECORDING_MS)
    await flushPromises()
    vi.useRealTimers()
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('recorded')
    expect(wrapper.find('.compare').exists()).toBe(true)
  })

  it("sans « Je l'ai dit » (mesure au micro seul), le conflit n'empêche pas la reconnaissance", async () => {
    recordRecordingConflict()
    const pinia = createPinia()
    setActivePinia(pinia)
    const wrapper = mount(MicButton, {
      props: { expected: EXPECTED, allowSaid: false },
      global: { plugins: [pinia] },
    })
    await attempt(wrapper, EXPECTED)
    expect(wrapper.emitted('result')?.[0]?.[0]).toMatchObject({ ok: true })
  })

  describe('sur iOS (une écoute démarrée avant la fin de la précédente reste sourde)', () => {
    beforeEach(() => {
      FakeRecognition.ios = true
    })
    afterEach(() => {
      FakeRecognition.ios = false
      vi.useRealTimers()
    })

    it('trois tentatives de suite sur la même phrase sont toutes entendues', async () => {
      const wrapper = mountMic()
      const state = () => wrapper.get('.mic-zone').attributes('data-mic')

      // 1. L'apprenant parle puis annule en glissant hors du micro : iOS n'émet `end` qu'après coup
      await wrapper.get('.mic').trigger('pointerdown', { button: 0, pointerId: 1 })
      await flushPromises()
      const first = FakeRecognition.last
      first.audioStart()
      first.interim('I have')
      await wrapper.get('.mic').trigger('pointermove', { clientX: 500, clientY: 500 })
      await wrapper.get('.mic').trigger('pointerup')
      await flushPromises()
      expect(state()).toBe('idle')
      expect(openTrackCount()).toBe(0)

      // 2. Il retouche le micro aussitôt : la nouvelle écoute attend que la précédente rende le micro
      await wrapper.get('.mic').trigger('pointerdown', { button: 0, pointerId: 2 })
      await wrapper.get('.mic').trigger('pointerup')
      await flushPromises()
      expect(FakeRecognition.instances).toHaveLength(1)
      first.end()
      await flushPromises()
      const second = FakeRecognition.last
      expect(second).not.toBe(first)
      expect(second.deaf).toBe(false)
      second.final('I have a reservation')
      await flushPromises()
      expect(state()).toBe('ok')
      expect(openTrackCount()).toBe(0)

      // 3. Encore une fois, sur la même phrase
      await wrapper.get('.mic').trigger('pointerdown', { button: 0, pointerId: 3 })
      await wrapper.get('.mic').trigger('pointerup')
      await flushPromises()
      const third = FakeRecognition.last
      expect(third).not.toBe(second)
      expect(third.deaf).toBe(false)
      third.final('I have a reservation')
      await flushPromises()
      expect(state()).toBe('ok')
      expect(FakeRecognition.instances.every((r) => !r.deaf)).toBe(true)
      expect(openTrackCount()).toBe(0)
    })

    it("aucune piste ne reste ouverte quand l'enregistreur n'émet jamais `stop`", async () => {
      vi.spyOn(FakeMediaRecorder.prototype, 'stop').mockImplementation(function (
        this: FakeMediaRecorder,
      ) {
        this.state = 'inactive'
      })
      vi.useFakeTimers()
      const wrapper = mountMic()
      await wrapper.get('.mic').trigger('click')
      await vi.advanceTimersByTimeAsync(0)
      expect(openTrackCount()).toBe(1)
      FakeRecognition.last.final('I have a reservation')
      await vi.advanceTimersByTimeAsync(STOP_TIMEOUT_MS)
      expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('ok')
      expect(openTrackCount()).toBe(0)
    })

    it('une lecture en cours se coupe avant que le micro s’ouvre', async () => {
      const wrapper = mountMic()
      await attempt(wrapper, 'I have a reservation')
      await wrapper.get('.cmp').trigger('click')
      const audio = FakeAudio.instances[0]!
      audio.start()
      expect(audio.paused).toBe(false)
      await wrapper.get('.mic').trigger('click')
      expect(audio.paused).toBe(true)
    })
  })
})

describe('MicButton : reconnaissance par le serveur (iPhone)', () => {
  let getUserMedia: ReturnType<typeof vi.fn>
  let fetchMock: ReturnType<typeof vi.fn>
  let respond: (body: unknown, status?: number) => void

  beforeEach(() => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
    vi.stubGlobal('localStorage', memoryStorage())
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
    vi.stubGlobal('AudioContext', FakeAudioContext)
    getUserMedia = vi.fn(async () => new FakeStream())
    vi.stubGlobal('navigator', {
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1',
      mediaDevices: { getUserMedia },
    })
    fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve, reject) => {
          respond = (body, status = 200) =>
            status === 0
              ? reject(new TypeError('Failed to fetch'))
              : resolve(new Response(JSON.stringify(body), { status }))
        }),
    )
    vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:moi')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    detectVoiceSupport()
  })

  afterEach(() => vi.restoreAllMocks())

  it('écoute, un appui envoie la phrase (« J’analyse… »), puis la réussite et « Moi »', async () => {
    const wrapper = mountMic()
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Parle !')
    expect(wrapper.get('.mic').attributes('aria-label')).toBe("Arrêter l'écoute")

    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('analyse')
    expect(wrapper.text()).toContain("J'analyse…")
    expect(fetchMock).toHaveBeenCalledOnce()

    respond({ alternatives: ['I have a reservation'] })
    await flushPromises()
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('ok')
    expect(wrapper.emitted('result')?.[0]?.[0]).toMatchObject({ ok: true })
    // Un seul micro ouvert : l'enregistrement envoyé est celui de « Moi »
    expect(getUserMedia).toHaveBeenCalledTimes(1)
    expect(FakeRecognition.instances).toHaveLength(0)
    expect(wrapper.findAll('.cmp').map((b) => b.text())).toEqual(['Moi', 'Modèle'])
    // Le flux reste ouvert pour la tentative suivante, et se coupe quand le micro s'en va
    expect(openTrackCount()).toBe(1)
    wrapper.unmount()
    await flushPromises()
    expect(openTrackCount()).toBe(0)
  })

  async function serverAttempt(wrapper: ReturnType<typeof mountMic>, said: string) {
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    respond({ alternatives: [said] })
    await flushPromises()
  }

  it('flux gardé : la tentative suivante ne rouvre pas le micro, et capte dès l’appui', async () => {
    const wrapper = mountMic()
    await serverAttempt(wrapper, 'I have')
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('retry')
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    expect(getUserMedia).toHaveBeenCalledTimes(1)
    expect(wrapper.get('.mic-state').text()).toBe('Parle !')
    expect(hasKeptStream()).toBe(true)
  })

  it('flux gardé : l’app en arrière-plan coupe le micro, l’appui suivant le rouvre', async () => {
    const wrapper = mountMic()
    await serverAttempt(wrapper, 'I have a reservation')
    expect(openTrackCount()).toBe(1)
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(openTrackCount()).toBe(0)
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    await serverAttempt(wrapper, 'I have a reservation')
    expect(getUserMedia).toHaveBeenCalledTimes(2)
  })

  it('flux gardé : quitter la page coupe le micro', async () => {
    const wrapper = mountMic()
    await serverAttempt(wrapper, 'I have a reservation')
    expect(openTrackCount()).toBe(1)
    window.dispatchEvent(new Event('pagehide'))
    expect(openTrackCount()).toBe(0)
    wrapper.unmount()
  })

  it('« Une seconde… » tant que le micro s’ouvre, « Parle ! » quand l’enregistreur tourne', async () => {
    let grant: (stream: FakeStream) => void = () => {}
    getUserMedia.mockImplementationOnce(() => new Promise((resolve) => (grant = resolve)))
    const wrapper = mountMic()
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    expect(wrapper.get('.mic-state').text()).toBe('Une seconde…')
    expect(wrapper.get('.mic-help').text()).toBe("J'ouvre le micro.")
    expect(wrapper.get('.mic-zone').attributes('data-capture')).toBeUndefined()
    grant(new FakeStream())
    await flushPromises()
    expect(wrapper.get('.mic-state').text()).toBe('Parle !')
    expect(wrapper.get('.mic-zone').attributes('data-capture')).toBe('on')
  })

  it('réseau perdu pendant l’analyse : la voix reste à comparer, « Je l’ai dit » valide', async () => {
    const wrapper = mountMic()
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    respond(null, 0)
    await flushPromises()
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('recorded')
    expect(wrapper.get('.mic-help').text()).toBe(
      "Je n'ai pas pu envoyer ta voix. Compare avec le modèle, puis touche « Je l'ai dit ».",
    )
    expect(wrapper.findAll('.cmp').map((b) => b.text())).toEqual(['Moi', 'Modèle'])
    expect(getVoiceState().offline).toBe(true)

    // Le serveur répond de nouveau : la vérification revient seule, la tentative reste à valider
    vi.mocked(fetch).mockImplementation(async () => new Response('{}'))
    window.dispatchEvent(new Event('online'))
    await flushPromises()
    expect(getVoiceState().offline).toBe(false)
    await wrapper.get('.said').trigger('click')
    expect(wrapper.emitted('said')).toHaveLength(1)
  })

  it('serveur en erreur : le micro reste, pour réessayer', async () => {
    const wrapper = mountMic()
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    respond({ detail: 'serveur occupé' }, 503)
    await flushPromises()
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('error')
    expect(wrapper.find('.said').exists()).toBe(true)
    expect(getVoiceState()).toMatchObject({ offline: false, networkError: true })
  })

  describe('hors ligne', () => {
    const go = async (online: boolean) => {
      Object.assign(navigator, { onLine: online })
      window.dispatchEvent(new Event(online ? 'online' : 'offline'))
      await flushPromises()
    }
    const HELP =
      "Hors ligne, je ne peux pas vérifier ta voix. Enregistre-toi, compare, puis touche « Je l'ai dit »."

    it('dès le premier mot : consigne, « Je l’ai dit », et le micro ne fait qu’enregistrer', async () => {
      Object.assign(navigator, { onLine: false })
      const wrapper = mountMic()
      expect(wrapper.get('.mic-help').text()).toBe(HELP)
      expect(wrapper.find('.said').exists()).toBe(true)
      await wrapper.get('.mic').trigger('click')
      await flushPromises()
      await wrapper.get('.mic').trigger('click')
      await flushPromises()
      expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('recorded')
      expect(wrapper.find('.cmp').text()).toBe('Moi')
      expect(fetchMock).not.toHaveBeenCalled()
      expect(wrapper.emitted('result')).toBeUndefined()
    })

    it('la vérification revient avec le réseau, une fois le serveur joint', async () => {
      Object.assign(navigator, { onLine: false })
      const wrapper = mountMic()
      // Le navigateur se dit en ligne, mais rien ne répond
      fetchMock.mockImplementation(async () => new Response('', { status: 502 }))
      await go(true)
      expect(wrapper.get('.mic-help').text()).toBe(HELP)
      fetchMock.mockImplementation(async () => new Response('{}'))
      await go(true)
      expect(wrapper.get('.mic-help').text()).toContain('Garde le doigt sur le micro')
      expect(wrapper.find('.said').exists()).toBe(false)
    })

    it('un enregistrement commencé hors ligne se termine comme tel, réseau revenu ou non', async () => {
      Object.assign(navigator, { onLine: false })
      const wrapper = mountMic()
      await wrapper.get('.mic').trigger('click')
      await flushPromises()
      fetchMock.mockImplementation(async () => new Response('{}'))
      await go(true)
      await wrapper.get('.mic').trigger('click')
      await flushPromises()
      expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('recorded')
      expect(wrapper.find('.said').exists()).toBe(true)
    })

    it('sans « Je l’ai dit » : dit que l’exercice demande le réseau', async () => {
      Object.assign(navigator, { onLine: false })
      const wrapper = mountMic()
      await wrapper.setProps({ allowSaid: false })
      expect(wrapper.get('.mic-help').text()).toBe(
        'Hors ligne, je ne peux pas vérifier ta voix. Cet exercice demande le réseau.',
      )
      expect(wrapper.get('.mic').attributes('disabled')).toBeDefined()
      expect(wrapper.find('.said').exists()).toBe(false)
    })
  })
})

describe('MicButton : maintenir pour parler', () => {
  type Wrapper = ReturnType<typeof mountMic>
  const state = (wrapper: Wrapper) => wrapper.get('.mic-zone').attributes('data-mic')
  const title = (wrapper: Wrapper) => wrapper.get('.mic-state').text()

  async function down(wrapper: Wrapper) {
    await wrapper.get('.mic').trigger('pointerdown', { button: 0, pointerId: 1 })
    await flushPromises()
  }

  async function up(wrapper: Wrapper, afterMs: number) {
    vi.setSystemTime(Date.now() + afterMs)
    await wrapper.get('.mic').trigger('pointerup')
    // Le navigateur tire un `click` après le relâcher : il ne doit rien changer
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
  })

  afterEach(() => vi.useRealTimers())

  it('maintenu : « Une seconde… », puis « Parle ! » quand le micro capte ; relâché : la phrase part', async () => {
    const wrapper = mountMic()
    expect(title(wrapper)).toBe('Maintiens pour parler')
    await down(wrapper)
    expect(state(wrapper)).toBe('listen')
    // Le micro ne capte pas encore : pas de « Parle ! », ni couleur ni anneau
    expect(title(wrapper)).toBe('Une seconde…')
    expect(wrapper.get('.mic-zone').attributes('data-capture')).toBeUndefined()
    expect(wrapper.get('.mic').classes()).toContain('mic--held')
    const recognition = FakeRecognition.last
    recognition.audioStart()
    await flushPromises()
    expect(title(wrapper)).toBe('Parle !')
    expect(wrapper.get('.mic-help').text()).toBe('Relâche pour envoyer.')
    expect(wrapper.get('.mic-zone').attributes('data-capture')).toBe('on')
    recognition.interim('I have a')

    await up(wrapper, 1200)
    expect(recognition.stopped).toBe(true)
    expect(recognition.aborted).toBe(false)
    expect(state(wrapper)).toBe('analyse')
    expect(title(wrapper)).toBe("J'analyse…")
    expect(wrapper.get('.mic').classes()).not.toContain('mic--held')

    recognition.final('I have a reservation')
    await flushPromises()
    expect(state(wrapper)).toBe('ok')
    expect(wrapper.emitted('result')).toHaveLength(1)
  })

  it('appui court : l’écoute continue, un second appui envoie', async () => {
    const wrapper = mountMic()
    await down(wrapper)
    const recognition = FakeRecognition.last
    recognition.audioStart()
    await up(wrapper, 150)
    expect(state(wrapper)).toBe('listen')
    expect(recognition.stopped).toBe(false)
    expect(title(wrapper)).toBe('Parle !')

    await down(wrapper)
    expect(recognition.stopped).toBe(true)
    expect(state(wrapper)).toBe('analyse')
    // Le relâcher de ce second appui ne relance rien
    await up(wrapper, 100)
    expect(FakeRecognition.instances).toHaveLength(1)
  })

  it('relâché avant que le micro capte (autorisation au premier usage) : l’écoute continue', async () => {
    const wrapper = mountMic()
    await down(wrapper)
    // Le doigt se lève pour toucher « Autoriser » : rien n'est encore capté
    await up(wrapper, 2000)
    const recognition = FakeRecognition.last
    expect(recognition.aborted).toBe(false)
    expect(recognition.stopped).toBe(false)
    expect(state(wrapper)).toBe('listen')
    // Le micro capte ; un appui envoie, comme après un appui court
    recognition.audioStart()
    await down(wrapper)
    expect(recognition.stopped).toBe(true)
  })

  it('glisser hors du bouton puis relâcher annule, sans compter d’échec', async () => {
    const wrapper = mountMic()
    await down(wrapper)
    FakeRecognition.last.audioStart()
    await wrapper.get('.mic').trigger('pointermove', { clientX: 400, clientY: -300 })
    expect(title(wrapper)).toBe('Relâche pour annuler')
    expect(wrapper.get('.mic').classes()).toContain('mic--outside')
    // Revenir sur le bouton rend l'envoi possible…
    await wrapper.get('.mic').trigger('pointermove', { clientX: 0, clientY: 0 })
    expect(title(wrapper)).toBe('Parle !')
    // … ressortir puis relâcher annule
    await wrapper.get('.mic').trigger('pointermove', { clientX: 400, clientY: -300 })
    await up(wrapper, 1500)
    expect(FakeRecognition.last.aborted).toBe(true)
    expect(state(wrapper)).toBe('idle')
    expect(wrapper.emitted('result')).toBeUndefined()
    expect(getVoiceState().consecutiveFailures).toBe(0)
  })

  it('un appui interrompu par le système (pointercancel) annule', async () => {
    const wrapper = mountMic()
    await down(wrapper)
    await wrapper.get('.mic').trigger('pointercancel')
    await flushPromises()
    expect(FakeRecognition.last.aborted).toBe(true)
    expect(state(wrapper)).toBe('idle')
  })

  it('clavier : Espace ou Entrée maintenus font la même chose', async () => {
    const wrapper = mountMic()
    for (const key of [' ', 'Enter']) {
      await wrapper.get('.mic').trigger('keydown', { key })
      await flushPromises()
      expect(title(wrapper)).toBe('Une seconde…')
      const recognition = FakeRecognition.last
      recognition.audioStart()
      await flushPromises()
      expect(title(wrapper)).toBe('Parle !')
      // La répétition de la touche maintenue ne relance rien
      await wrapper.get('.mic').trigger('keydown', { key, repeat: true })
      vi.setSystemTime(Date.now() + 800)
      await wrapper.get('.mic').trigger('keyup', { key })
      await flushPromises()
      expect(recognition.stopped).toBe(true)
      recognition.final('I have a reservation')
      await flushPromises()
      expect(state(wrapper)).toBe('ok')
    }
    expect(FakeRecognition.instances).toHaveLength(2)
  })

  it('clavier : Échap pendant l’appui annule', async () => {
    const wrapper = mountMic()
    await wrapper.get('.mic').trigger('keydown', { key: ' ' })
    await wrapper.get('.mic').trigger('keydown', { key: 'Escape' })
    await flushPromises()
    expect(FakeRecognition.last.aborted).toBe(true)
    expect(state(wrapper)).toBe('idle')
  })

  describe('sur iPhone : pas de sélection de texte pendant l’appui', () => {
    /** Envoie un `touchstart` annulable au micro, comme iOS ; rend vrai s'il a été annulé. */
    function touchStart(wrapper: Wrapper): boolean {
      const event = new Event('touchstart', { bubbles: true, cancelable: true })
      wrapper.get('.mic').element.dispatchEvent(event)
      return event.defaultPrevented
    }

    /** Sélectionne le texte d'un paragraphe voisin, comme iOS sur un doigt maintenu. */
    function selectNeighbour(): Selection {
      const selection = document.getSelection()!
      const range = document.createRange()
      range.selectNodeContents(document.getElementById('neighbour')!)
      selection.removeAllRanges()
      selection.addRange(range)
      document.dispatchEvent(new Event('selectionchange'))
      return selection
    }

    beforeEach(() => {
      document.body.innerHTML = '<p id="neighbour">Modèle</p>'
    })

    afterEach(() => {
      document.getSelection()?.removeAllRanges()
      document.body.innerHTML = ''
    })

    it('le `touchstart` du micro est annulé : iOS ne lance pas son geste de sélection', () => {
      const wrapper = mountMic()
      expect(touchStart(wrapper)).toBe(true)
    })

    it('le menu contextuel du micro est bloqué', () => {
      const wrapper = mountMic()
      const event = new Event('contextmenu', { bubbles: true, cancelable: true })
      wrapper.get('.mic').element.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(true)
    })

    it('touchstart annulé, donc sans `click` : maintenu puis relâché, la phrase part', async () => {
      const wrapper = mountMic()
      await down(wrapper)
      touchStart(wrapper)
      const recognition = FakeRecognition.last
      recognition.audioStart()
      vi.setSystemTime(Date.now() + 1200)
      await wrapper.get('.mic').trigger('pointerup')
      await flushPromises()
      expect(recognition.stopped).toBe(true)
      expect(state(wrapper)).toBe('analyse')
    })

    it('touchstart annulé, donc sans `click` : l’appui court marche toujours', async () => {
      const wrapper = mountMic()
      await down(wrapper)
      touchStart(wrapper)
      const recognition = FakeRecognition.last
      recognition.audioStart()
      vi.setSystemTime(Date.now() + 150)
      await wrapper.get('.mic').trigger('pointerup')
      await flushPromises()
      expect(state(wrapper)).toBe('listen')
      expect(recognition.stopped).toBe(false)

      await down(wrapper)
      touchStart(wrapper)
      expect(recognition.stopped).toBe(true)
      expect(state(wrapper)).toBe('analyse')
    })

    it('une sélection apparue pendant l’appui est vidée ; après le relâcher, plus rien n’y touche', async () => {
      const wrapper = mountMic()
      const before = selectNeighbour()
      await down(wrapper)
      // Celle d'avant l'appui part dès que le doigt se pose
      expect(before.rangeCount).toBe(0)
      expect(selectNeighbour().rangeCount).toBe(0)

      FakeRecognition.last.audioStart()
      vi.setSystemTime(Date.now() + 1200)
      await wrapper.get('.mic').trigger('pointerup')
      await flushPromises()
      // Hors appui, l'apprenant peut sélectionner le texte de la carte
      expect(selectNeighbour().rangeCount).toBe(1)
    })

    it('démonté pendant l’appui : la sélection n’est plus surveillée', async () => {
      const wrapper = mountMic()
      await down(wrapper)
      wrapper.unmount()
      expect(selectNeighbour().rangeCount).toBe(1)
    })
  })

  it('un `click` seul (lecteur d’écran) bascule : un pour commencer, un pour envoyer', async () => {
    const wrapper = mountMic()
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    FakeRecognition.last.audioStart()
    await wrapper.get('.mic').trigger('click')
    expect(FakeRecognition.last.stopped).toBe(true)
  })

  it('phrase refusée : « J’ai entendu » montre ce que l’app a compris', async () => {
    const wrapper = mountMic()
    await down(wrapper)
    FakeRecognition.last.final('I love the evolution')
    await flushPromises()
    expect(state(wrapper)).toBe('retry')
    expect(wrapper.get('.mic-heard').text()).toBe("J'ai entendu : I love the evolution")
    expect(wrapper.get('.mic-heard em').attributes('lang')).toBe('en')
    // Rien de tel après une réussite, ni au départ de la tentative suivante
    await up(wrapper, 100)
    await down(wrapper)
    expect(wrapper.find('.mic-heard').exists()).toBe(false)
    FakeRecognition.last.final('I have a reservation')
    await flushPromises()
    expect(wrapper.find('.mic-heard').exists()).toBe(false)
  })

  it('avec un juge, « J’ai entendu » apparaît aussi sur un refus', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const wrapper = mount(MicButton, {
      props: {
        expected: 'question-1',
        judge: () => ({ ok: false, score: 0, missing: [] }),
      },
      global: { plugins: [pinia] },
    })
    await down(wrapper)
    FakeRecognition.last.final('walkout')
    await flushPromises()
    expect(wrapper.get('.mic-heard').text()).toBe("J'ai entendu : walkout")
  })
})

describe('MicButton : exigence de prononciation', () => {
  beforeEach(() => vi.stubGlobal('webkitSpeechRecognition', FakeRecognition))

  function mountWith(expected: string, profile: Partial<Profile>) {
    const pinia = createPinia()
    setActivePinia(pinia)
    useProfileStore().profile = { level: 'beginner', pronunciation: 'auto', ...profile } as Profile
    return mount(MicButton, { props: { expected }, global: { plugins: [pinia] } })
  }

  async function say(wrapper: ReturnType<typeof mountWith>, text: string) {
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final(text)
    await flushPromises()
  }

  it('validé mais imparfait : « Validé ! J’ai entendu », le mot écorché mis en valeur', async () => {
    const wrapper = mountWith('I do a workout every morning', {})
    await say(wrapper, 'I do a walkout every morning')
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('ok')
    expect(wrapper.get('.mic-state').text()).toBe('Validé !')
    expect(wrapper.get('.mic-heard').text()).toBe("J'ai entendu : I do a walkout every morning")
    expect(wrapper.findAll('.mic-close').map((m) => m.text())).toEqual(['walkout'])
    expect(wrapper.emitted('result')?.[0]?.[0]).toMatchObject({ ok: true })
  })

  it('validé avec un mot manquant : l’aide le dit', async () => {
    const wrapper = mountWith('I have a reservation for two nights', {})
    await say(wrapper, 'I have a reservation for tree nice')
    expect(wrapper.get('.mic-state').text()).toBe('Validé !')
    expect(wrapper.get('.mic-help').text()).toBe(
      'Il manquait «\u00a0two\u00a0» ; écoute le modèle pour les mots en couleur.',
    )
  })

  it('des mots séparés manquent : le message ne les recolle pas, l’activité les marque', async () => {
    vi.useFakeTimers()
    const phrase = "That was a close call. One more second and they'd have caught us."
    const wrapper = mountWith(phrase, {})
    await say(wrapper, 'That was a close call and they would')
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('retry')
    expect(wrapper.get('.mic-help').text()).toBe('Il manquait une partie de la phrase. Réessaie.')
    // « One more second », puis « have caught us. »
    expect(wrapper.emitted('update:missing')?.slice(-1)[0]).toEqual([[5, 6, 7, 10, 11, 12]])
    // La couleur ne s'entend pas : l'annonce cite les mots, une seule fois
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
    expect(announcement.value).toEqual([
      'Presque !',
      'Il manquait une partie de la phrase. Réessaie.',
      'Mots manquants :',
      { en: 'One more second, have caught us' },
      "J'ai entendu :",
      { en: 'That was a close call and they would' },
    ])
    // Une nouvelle tentative efface les marques
    await wrapper.get('.mic').trigger('click')
    expect(wrapper.emitted('update:missing')?.slice(-1)[0]).toEqual([[]])
    vi.useRealTimers()
  })

  it('une contraction manquante est citée comme la phrase l’écrit', async () => {
    const wrapper = mountWith("One more second and they'd have caught us.", {})
    await say(wrapper, 'One more second and have caught us')
    expect(wrapper.get('.mic-help').text()).toBe("Il manquait «\u00a0they'd\u00a0».")
  })

  it('rien de reconnu : pas de « il manquait », ni de phrase entière en couleur', async () => {
    const wrapper = mountWith('I have a reservation', {})
    await say(wrapper, 'banana')
    expect(wrapper.get('.mic-help').text()).toBe('Réessaie, un peu plus lentement.')
    expect(wrapper.emitted('update:missing')).toBeUndefined()
  })

  it('une phrase parfaite reste « Parfait ! », sans « J’ai entendu »', async () => {
    const wrapper = mountWith('I do a workout every morning', {})
    await say(wrapper, 'I do a workout every morning')
    expect(wrapper.get('.mic-state').text()).toBe('Parfait !')
    expect(wrapper.find('.mic-heard').exists()).toBe(false)
  })

  it('le seuil suit le niveau en automatique', async () => {
    const beginner = mountWith('workout', { level: 'beginner' })
    await say(beginner, 'walkout')
    expect(beginner.get('.mic-zone').attributes('data-mic')).toBe('ok')
    beginner.unmount()

    const advanced = mountWith('workout', { level: 'advanced' })
    await say(advanced, 'walkout')
    expect(advanced.get('.mic-zone').attributes('data-mic')).toBe('retry')
    expect(advanced.get('.mic-heard').text()).toBe("J'ai entendu : walkout")
  })

  it('une exigence imposée passe avant le niveau', async () => {
    const wrapper = mountWith('workout', { level: 'beginner', pronunciation: 'strict' })
    await say(wrapper, 'walkout')
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('retry')
  })
})

describe('MicButton : maintenir pour parler, par le serveur', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'],
    })
    FakeAudioContext.instances = []
    FakeAudioContext.level = 0
    resetLevelMeter()
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
    vi.stubGlobal('localStorage', memoryStorage())
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
    vi.stubGlobal('AudioContext', FakeAudioContext)
    vi.stubGlobal('navigator', {
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1',
      mediaDevices: { getUserMedia: vi.fn(async () => new FakeStream()) },
    })
    fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ alternatives: ['I have a reservation'] })),
    )
    vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:moi')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    detectVoiceSupport()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('le silence ne coupe rien ; la jauge suit la voix ; le relâcher envoie', async () => {
    const wrapper = mountMic()
    await wrapper.get('.mic').trigger('pointerdown', { button: 0, pointerId: 1 })
    await vi.advanceTimersByTimeAsync(100)
    FakeAudioContext.level = 0.2
    await vi.advanceTimersByTimeAsync(600)
    const zone = wrapper.get('.mic-zone')
    expect(zone.attributes('data-level')).toBe('live')
    expect(Number(zone.attributes('style')?.match(/--level:\s*([\d.]+)/)?.[1])).toBeGreaterThan(0.5)
    FakeAudioContext.level = 0
    // Trois secondes de silence, doigt toujours posé : rien ne part
    await vi.advanceTimersByTimeAsync(3000)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(zone.attributes('data-mic')).toBe('listen')

    await wrapper.get('.mic').trigger('pointerup')
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchMock).toHaveBeenCalledOnce()
    await flushPromises()
    expect(zone.attributes('data-mic')).toBe('ok')
    expect(zone.attributes('style')).toContain('--level: 0.00')
  })

  it(`doigt toujours posé, le butoir de ${LISTEN_TIMEOUT_MS / 1000} s envoie la phrase`, async () => {
    const wrapper = mountMic()
    await wrapper.get('.mic').trigger('pointerdown', { button: 0, pointerId: 1 })
    await vi.advanceTimersByTimeAsync(LISTEN_TIMEOUT_MS - 100)
    expect(fetchMock).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(200)
    expect(fetchMock).toHaveBeenCalledOnce()
    await flushPromises()
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('ok')
    // Le relâcher, bien après, ne relance rien
    await wrapper.get('.mic').trigger('pointerup')
    await flushPromises()
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('ok')
  })

  it('appui court : « Touche le micro pour envoyer », puis un second appui envoie', async () => {
    const wrapper = mountMic()
    await wrapper.get('.mic').trigger('pointerdown', { button: 0, pointerId: 1 })
    await vi.advanceTimersByTimeAsync(100)
    await wrapper.get('.mic').trigger('pointerup')
    await vi.advanceTimersByTimeAsync(2000)
    expect(wrapper.get('.mic-help').text()).toBe('Touche le micro pour envoyer.')
    expect(fetchMock).not.toHaveBeenCalled()
    await wrapper.get('.mic').trigger('pointerdown', { button: 0, pointerId: 2 })
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchMock).toHaveBeenCalledOnce()
  })
})
