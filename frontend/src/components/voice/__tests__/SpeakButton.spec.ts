import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { resetVoiceState } from '@/services/voice/state'
import { FakeSynthesis, FakeUtterance } from '@/services/voice/__tests__/fakes'
import { useProfileStore } from '@/stores/profile'
import type { Profile } from '@/services/api'

const speak = vi.fn((_text: string, _options: unknown) => Promise.resolve())
vi.mock('@/services/voice/tts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/voice/tts')>()),
  speak: (text: string, options: unknown) => speak(text, options),
}))

const { default: SpeakButton } = await import('../SpeakButton.vue')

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

  it('se désactive quand le navigateur ne sait pas lire', () => {
    vi.unstubAllGlobals()
    const wrapper = mountSpeak({})
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
  })
})
