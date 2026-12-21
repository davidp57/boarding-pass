import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { detectVoiceSupport, resetListening } from '@/services/voice/asr'
import { resetAudioPlayer } from '@/services/voice/audio'
import { MAX_RECORDING_MS, openTrackCount, STOP_TIMEOUT_MS } from '@/services/voice/recorder'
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
    expect(wrapper.text()).toContain('Il manquait « a reservation »')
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
    await wrapper.setProps({ judge: () => ({ ok: true, score: 1, missing: [], heard: 'x' }) })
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
    expect(wrapper.text()).toContain("Je t'enregistre")
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('recorded')
    expect(wrapper.find('.compare').exists()).toBe(true)
  })

  it('la durée maximale coupe le micro : l’écran passe à la réécoute', async () => {
    recordRecordingConflict()
    const wrapper = mountMic()
    vi.useFakeTimers()
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain("Je t'enregistre")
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

      // 1. L'apprenant parle puis arrête l'écoute lui-même : iOS n'émet `end` qu'après coup
      await wrapper.get('.mic').trigger('click')
      await flushPromises()
      const first = FakeRecognition.last
      first.audioStart()
      first.interim('I have')
      await wrapper.get('.mic').trigger('click')
      await flushPromises()
      expect(state()).toBe('idle')
      expect(openTrackCount()).toBe(0)

      // 2. Il retouche le micro aussitôt : la nouvelle écoute attend que la précédente rende le micro
      await wrapper.get('.mic').trigger('click')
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
      await wrapper.get('.mic').trigger('click')
      await flushPromises()
      const third = FakeRecognition.last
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
    expect(wrapper.text()).toContain("Je t'écoute…")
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
    expect(openTrackCount()).toBe(0)
  })

  it('hors ligne : « Je l’ai dit » apparaît tout de suite', async () => {
    const wrapper = mountMic()
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    respond(null, 0)
    await flushPromises()
    expect(wrapper.get('.mic-zone').attributes('data-mic')).toBe('error')
    expect(wrapper.find('.said').exists()).toBe(true)
    expect(getVoiceState().networkError).toBe(true)
  })
})
