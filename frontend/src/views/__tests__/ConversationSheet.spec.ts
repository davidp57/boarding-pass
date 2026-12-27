import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import '@/content/__tests__/loaded'
import { getTheme } from '@/content/themes'
import type { Profile } from '@/services/api'
import { useProfileStore } from '@/stores/profile'

import ConversationSheet from '../ConversationSheet.vue'

const theme = getTheme('travel-airport-hotel', {})!

async function mountSheet(themeId = theme.id) {
  const pinia = createPinia()
  setActivePinia(pinia)
  useProfileStore().profile = { genre: 'neutre' } as Profile
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/themes/:themeId/sheet', name: 'sheet', component: ConversationSheet },
      { path: '/themes', name: 'themes', component: { template: '<i />' } },
    ],
  })
  await router.push(`/themes/${themeId}/sheet`)
  return mount(ConversationSheet, { global: { plugins: [pinia, router] } })
}

const button = (wrapper: Awaited<ReturnType<typeof mountSheet>>, label: string) =>
  wrapper.findAll('button').find((b) => b.text() === label)!

afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'share')
})

describe('ConversationSheet', () => {
  it('liste tous les mots avec prononciation et traduction, puis les questions', async () => {
    const wrapper = await mountSheet()
    const words = wrapper.findAll('.words li')
    expect(words).toHaveLength(theme.words.length)
    expect(words[0]!.text()).toContain(theme.words[0]!.pron)
    expect(words[0]!.text()).toContain(theme.words[0]!.fr)
    expect(wrapper.findAll('.questions li')).toHaveLength(theme.challenge.length)
    expect(wrapper.text()).toContain(theme.challenge[0]!.en)
  })

  it('imprime', async () => {
    const print = vi.fn()
    vi.stubGlobal('print', print)
    const wrapper = await mountSheet()
    await button(wrapper, 'Imprimer').trigger('click')
    expect(print).toHaveBeenCalled()
  })

  it('partage avec la Web Share API quand elle existe', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    const wrapper = await mountSheet()
    await button(wrapper, 'Partager').trigger('click')
    await flushPromises()
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: window.location.href }))
  })

  it('copie le lien sans Web Share API', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const wrapper = await mountSheet()
    await button(wrapper, 'Partager').trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith(window.location.href)
  })

  it('annonce un thème inconnu', async () => {
    const wrapper = await mountSheet('nope')
    expect(wrapper.text()).toContain("Ce thème n'existe pas")
  })
})
