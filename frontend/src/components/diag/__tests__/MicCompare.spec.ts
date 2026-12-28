import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { asrApi } from '@/services/api'
import { FakeMediaRecorder, FakeStream } from '@/services/voice/__tests__/fakes'
import { openTrackCount } from '@/services/voice/recorder'

import MicCompare from '../MicCompare.vue'

const mountCompare = () => mount(MicCompare)
type Wrapper = ReturnType<typeof mountCompare>

async function press(wrapper: Wrapper, id: string, label: string): Promise<void> {
  const button = wrapper
    .findAll(`[data-profile="${id}"] button`)
    .find((candidate) => candidate.text() === label)
  if (!button) throw new Error(`pas de bouton « ${label} »`)
  await button.trigger('click')
  await flushPromises()
}

beforeEach(() => {
  let n = 0
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia: async () => new FakeStream({ echoCancellation: false }) },
  })
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:take/${n++}`)
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  vi.spyOn(asrApi, 'recognize').mockResolvedValue({ alternatives: ['Excuse me.'] })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('MicCompare', () => {
  it('enregistre une prise, dit ce qui est appliqué et ce que Whisper a compris', async () => {
    const wrapper = mountCompare()
    await press(wrapper, 'brut', 'Enregistrer')
    expect(wrapper.emitted('busy')).toEqual([[true]])
    // Une seule prise à la fois
    expect(wrapper.find('[data-profile="app"] button').attributes('disabled')).toBeDefined()
    await press(wrapper, 'brut', 'Arrêter')
    const card = wrapper.find('[data-profile="brut"]').text()
    expect(card).toContain('écho non · bruit non réglable')
    expect(card).toContain('Whisper a compris : « Excuse me. »')
    expect(card).toContain('Réécouter')
    expect(wrapper.emitted('busy')).toEqual([[true], [false]])
    expect(wrapper.emitted<[string[]]>('summary')?.pop()?.[0]).toContain(
      '  Whisper a compris : « Excuse me. »',
    )
    wrapper.unmount()
  })

  it("quitter la page coupe le micro, même pendant l'ouverture", async () => {
    const wrapper = mountCompare()
    void wrapper.find('[data-profile="app"] button').trigger('click')
    wrapper.unmount()
    await flushPromises()
    expect(openTrackCount()).toBe(0)
  })

  it('quitter la page libère les prises', async () => {
    const wrapper = mountCompare()
    await press(wrapper, 'app', 'Enregistrer')
    await press(wrapper, 'app', 'Arrêter')
    vi.mocked(URL.revokeObjectURL).mockClear()
    wrapper.unmount()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:take/1')
  })
})
