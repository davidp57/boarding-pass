import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { i18n } from '@/i18n'
import HomeView from '../HomeView.vue'

function mountHome() {
  return mount(HomeView, { global: { plugins: [createPinia(), i18n] } })
}

describe('HomeView', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('affiche le titre et la version', () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
    const wrapper = mountHome()
    expect(wrapper.text()).toContain('Boarding Pass')
    expect(wrapper.text()).toContain('Version')
  })

  it('indique que le serveur est en ligne quand /api/health répond', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
    const wrapper = mountHome()
    await flushPromises()
    expect(wrapper.get('[data-testid="status"]').text()).toContain('en ligne')
  })

  it('indique que le serveur est injoignable sur erreur réseau', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('réseau')))
    const wrapper = mountHome()
    await flushPromises()
    expect(wrapper.get('[data-testid="status"]').text()).toContain('injoignable')
  })
})
