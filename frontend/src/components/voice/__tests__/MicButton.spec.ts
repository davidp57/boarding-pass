import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { resetVoiceState } from '@/services/voice/state'
import { FakeRecognition, FakeSynthesis, FakeUtterance } from '@/services/voice/__tests__/fakes'

import MicButton from '../MicButton.vue'

const EXPECTED = 'I have a reservation'

function mountMic() {
  const pinia = createPinia()
  setActivePinia(pinia)
  return mount(MicButton, { props: { expected: EXPECTED }, global: { plugins: [pinia] } })
}

beforeEach(() => {
  FakeRecognition.instances = []
  resetVoiceState()
  vi.stubGlobal('speechSynthesis', new FakeSynthesis())
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
})

afterEach(() => vi.unstubAllGlobals())

describe('MicButton avec la reconnaissance vocale', () => {
  beforeEach(() => vi.stubGlobal('webkitSpeechRecognition', FakeRecognition))

  it('juge avec le scorer passé, émet `scored` et affiche son message de reprise', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const score = vi.fn((alternatives: string[]) => ({ ok: alternatives[0] === 'gg' }))
    const wrapper = mount(MicButton, {
      props: { expected: 'gg', scorer: { key: 'chat/gg', score, retryMessage: 'Dis gg.' } },
      global: { plugins: [pinia] },
    })
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final('hello')
    await flushPromises()
    expect(wrapper.text()).toContain('Dis gg.')
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final('gg')
    await flushPromises()
    expect(score).toHaveBeenLastCalledWith(['gg'])
    expect(wrapper.emitted('scored')?.map(([r]) => r.ok)).toEqual([false, true])
    expect(wrapper.emitted('result')).toBeUndefined()
  })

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
