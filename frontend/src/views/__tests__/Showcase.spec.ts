import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { setAppearance } from '@/design/appearance'
import ShowcaseView from '@/views/ShowcaseView.vue'

describe('Vitrine', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(() => setAppearance('auto'))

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
