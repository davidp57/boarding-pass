import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { resetVoiceState } from '@/services/voice/state'
import { FakeSynthesis, FakeUtterance } from '@/services/voice/__tests__/fakes'
import { useProfileStore } from '@/stores/profile'
import type { Profile } from '@/services/api'
import { dismissToast, toasts } from '@/components/ui/toasts'
import { AUDIO_MISSING, TtsError } from '@/services/voice/tts'
import { defineComponent, h } from 'vue'

const speak = vi.fn((_text: string, _options: unknown) => Promise.resolve())
vi.mock('@/services/voice/tts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/voice/tts')>()),
  speak: (text: string, options: unknown) => speak(text, options),
}))

const { default: SpeakButton } = await import('../SpeakButton.vue')
const { provideAudioHome, useAudioNotice } = await import('../useAudioNotice')

function mountSpeak(props: Record<string, unknown>, profile: Partial<Profile> = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  useProfileStore().profile = { voice: 'en-GB', slowSpeech: false, ...profile } as Profile
  return mount(SpeakButton, {
    props: { text: 'breakfast', ...props },
    global: { plugins: [pinia] },
  })
}

beforeEach(() => {
  speak.mockClear()
  resetVoiceState()
  vi.stubGlobal('speechSynthesis', new FakeSynthesis())
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
})

afterEach(() => vi.unstubAllGlobals())

describe('SpeakButton', () => {
  it('lit le texte avec la voix du profil, à vitesse normale', async () => {
    const wrapper = mountSpeak({})
    expect(wrapper.text()).toContain('Écouter')
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(speak).toHaveBeenCalledWith('breakfast', { accent: 'en-GB', speed: 'normal' })
    expect(wrapper.emitted('played')).toHaveLength(1)
  })

  it('suit le réglage « voix lente » du profil', async () => {
    const wrapper = mountSpeak({}, { slowSpeech: true })
    await wrapper.get('button').trigger('click')
    expect(speak).toHaveBeenCalledWith('breakfast', { accent: 'en-GB', speed: 'slow' })
  })

  it('« Lentement » force la lecture lente', async () => {
    const wrapper = mountSpeak({ speed: 'slow' })
    expect(wrapper.text()).toContain('Lentement')
    await wrapper.get('button').trigger('click')
    expect(speak).toHaveBeenCalledWith('breakfast', { accent: 'en-GB', speed: 'slow' })
  })

  it('hors ligne, dit où télécharger un audio absent ; un second appui remplace le message', async () => {
    const missing = new TtsError('absent', AUDIO_MISSING)
    speak.mockRejectedValueOnce(missing).mockRejectedValueOnce(missing)
    const wrapper = mountSpeak({})
    for (let taps = 0; taps < 2; taps++) {
      await wrapper.get('button').trigger('click')
      await flushPromises()
    }
    expect(toasts.value.map((t) => t.text)).toEqual([
      "Cet audio n'est pas sur ton téléphone. Télécharge-le depuis la page du thème quand tu auras du réseau.",
    ])
    expect(wrapper.emitted('played')).toBeUndefined()
    expect(wrapper.classes()).not.toContain('speak--playing')
    dismissToast(toasts.value[0]!.id)
  })

  it('le message renvoie au dictionnaire dans son écran, et ne vient qu’une fois par activité', () => {
    const Activity = defineComponent({
      setup() {
        const { tellOnce } = useAudioNotice()
        const missing = new TtsError('absent', AUDIO_MISSING)
        expect([tellOnce(missing), tellOnce(missing), tellOnce(new Error('autre'))]).toEqual([
          true,
          true,
          false,
        ])
        return () => null
      },
    })
    mount(
      defineComponent({
        setup() {
          provideAudioHome('dictionary')
          return () => h(Activity)
        },
      }),
    )
    expect(toasts.value).toHaveLength(1)
    expect(toasts.value[0]!.text).toContain('depuis le dictionnaire')
    dismissToast(toasts.value[0]!.id)
  })

  it('se désactive quand le navigateur ne sait pas lire', () => {
    vi.unstubAllGlobals()
    const wrapper = mountSpeak({})
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
  })
})
