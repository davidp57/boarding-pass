import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { setAppearance } from '@/design/appearance'
import ShowcaseView from '@/views/ShowcaseView.vue'

import { memoryStorage } from './gameFixture'

describe('Vitrine', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage())
    setActivePinia(createPinia())
  })
  afterEach(() => {
    setAppearance('auto')
    vi.unstubAllGlobals()
  })

  it("rend en partant l'apparence choisie dans les réglages", async () => {
    setAppearance('dark')
    const wrapper = mount(ShowcaseView, { global: { stubs: ['RouterLink'] } })
    const light = wrapper.findAll('button').find((b) => b.text() === 'Clair')!
    await light.trigger('click')
    expect(document.documentElement.dataset.theme).toBe('light')
    wrapper.unmount()
    expect(document.documentElement.dataset.theme).toBe('dark')
  })
})
