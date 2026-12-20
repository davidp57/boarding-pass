import { mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'

import type { Profile } from '@/services/api'
import { useProfileStore } from '@/stores/profile'

import DuoView from '../DuoView.vue'

function mountDuo(activeThemes: string[]) {
  const pinia = createPinia()
  setActivePinia(pinia)
  useProfileStore().profile = { activeThemes } as Profile
  return mount(DuoView, { global: { plugins: [pinia], stubs: { RouterLink: RouterLinkStub } } })
}

describe('DuoView', () => {
  it('propose les thèmes actifs et mène au défi', () => {
    const wrapper = mountDuo(['travel-airport-hotel', 'inconnu'])
    const links = wrapper
      .findAllComponents(RouterLinkStub)
      .filter((l) => (l.props('to') as { name: string }).name === 'challenge')
    expect(links).toHaveLength(1)
    expect(links[0]!.props('to')).toEqual({
      name: 'challenge',
      params: { themeId: 'travel-airport-hotel' },
    })
  })

  it('invite à choisir un thème quand aucun n’est actif', () => {
    const wrapper = mountDuo([])
    expect(wrapper.text()).toContain('Aucun thème actif')
  })
})
