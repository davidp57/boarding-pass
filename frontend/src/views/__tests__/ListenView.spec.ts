import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it } from 'vitest'

import { themes } from '@/content/themes'
import { setAudioIndex, themeSpeechKeys } from '@/services/voice/audio'

import ListenView from '../ListenView.vue'

afterEach(() => setAudioIndex(null))

function mountView() {
  return mount(ListenView, {
    global: { plugins: [createPinia()], stubs: { RouterLink: true } },
  })
}

const travel = themes.find((t) => t.id === 'travel-airport-hotel')!
const first = themeSpeechKeys(travel)[0]!

describe('ListenView', () => {
  it('liste chaque texte avec son lecteur, sans lecture automatique', async () => {
    setAudioIndex({
      version: 1,
      generator: 'test',
      voices: { 'en-US': { [first]: 'us.mp3' }, 'en-GB': { [first]: 'gb.mp3' } },
    })
    const wrapper = mountView()
    await flushPromises()
    const all = themes.reduce((n, t) => n + themeSpeechKeys(t).length, 0)
    expect(wrapper.findAll('.row')).toHaveLength(all)
    const audio = wrapper.get('audio')
    expect(audio.attributes('src')).toBe('/audio/us.mp3')
    expect(audio.attributes('preload')).toBe('none')
    expect(audio.attributes('autoplay')).toBeUndefined()
    expect(wrapper.text()).toContain(`dont ${all - 1} sans fichier`)

    await wrapper
      .findAll('.seg button')
      .find((b) => b.text() === 'Britannique')!
      .trigger('click')
    expect(wrapper.get('audio').attributes('src')).toBe('/audio/gb.mp3')
  })

  it('filtre les textes', async () => {
    setAudioIndex({ version: 1, generator: 'test', voices: {} })
    const wrapper = mountView()
    await flushPromises()
    await wrapper.get('input').setValue(first)
    expect(wrapper.findAll('.row').length).toBeGreaterThan(0)
    for (const row of wrapper.findAll('.row .text')) {
      expect(row.text().toLowerCase()).toContain(first.toLowerCase())
    }
  })
})
