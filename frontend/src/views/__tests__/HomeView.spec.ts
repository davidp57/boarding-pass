import { mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'

import type { Profile } from '@/services/api'
import { useProfileStore } from '@/stores/profile'

import HomeView from '../HomeView.vue'

function mountHome(profile: Partial<Profile> | null) {
  const pinia = createPinia()
  setActivePinia(pinia)
  useProfileStore().profile = profile as Profile | null
  return mount(HomeView, { global: { plugins: [pinia], stubs: { RouterLink: RouterLinkStub } } })
}

describe('HomeView', () => {
  it('salue l’apprenant par son prénom, avec l’accord du profil', () => {
    const wrapper = mountHome({ displayName: 'you', genre: 'f' })
    expect(wrapper.get('h1').text()).toBe('Hello, you')
    expect(wrapper.text()).toContain("Prête pour l'embarquement ?")
  })

  it('accorde au neutre sans profil chargé', () => {
    const wrapper = mountHome(null)
    expect(wrapper.get('h1').text()).toBe('Hello')
    expect(wrapper.text()).toContain("Prêt·e pour l'embarquement ?")
  })

  it('mène aux réglages', () => {
    const wrapper = mountHome({ displayName: 'you', genre: 'm' })
    expect(wrapper.getComponent(RouterLinkStub).props('to')).toEqual({ name: 'settings' })
  })
})
