import { RouterLinkStub } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { themes } from '@/content/themes'

import ThemesView from '../ThemesView.vue'
import { mountScreen, setupGame, TRAVEL } from './gameFixture'

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('ThemesView', () => {
  it('montre tous les thèmes du niveau du profil, sans rien à basculer', () => {
    const { pinia } = setupGame({ activeThemes: [TRAVEL] })
    const wrapper = mountScreen(ThemesView, pinia)

    const beginner = themes.filter((t) => t.level === 'beginner')
    expect(wrapper.findAll('.rows li')).toHaveLength(beginner.length)
    // Jouer seulement : ni statut ni interrupteur, chaque ligne annonce son lien
    expect(wrapper.find('button.status').exists()).toBe(false)
    expect(wrapper.find('[aria-pressed]:not(.seg button)').exists()).toBe(false)
    expect(wrapper.findAll('.rows .go')).toHaveLength(beginner.length)
    expect(wrapper.text()).not.toContain('à bord')
  })

  it('renvoie aux réglages pour choisir les thèmes des séances', () => {
    const { pinia } = setupGame()
    const wrapper = mountScreen(ThemesView, pinia)
    const targets = wrapper.findAllComponents(RouterLinkStub).map((l) => l.props('to'))
    expect(targets).toContainEqual({ name: 'settings', hash: '#s-themes' })
  })

  it('filtre par niveau, et le dit quand aucun thème ne correspond', async () => {
    const { pinia } = setupGame()
    const wrapper = mountScreen(ThemesView, pinia)

    const advanced = wrapper.findAll('button').find((b) => b.text() === 'Avancé')!
    await advanced.trigger('click')
    const count = themes.filter((t) => t.level === 'advanced').length
    expect(wrapper.findAll('.rows li')).toHaveLength(count)
    expect(wrapper.text().includes('Aucun thème à ce niveau')).toBe(count === 0)
  })

  it('prend le niveau du profil chargé après le montage, sans écraser un choix', async () => {
    const { pinia, profileStore } = setupGame()
    const loaded = profileStore.profile!
    profileStore.profile = null
    const wrapper = mountScreen(ThemesView, pinia)
    const pressed = () => wrapper.get('[aria-pressed="true"], [aria-checked="true"]').text()

    profileStore.profile = { ...loaded, level: 'intermediate' }
    await wrapper.vm.$nextTick()
    expect(pressed()).toBe('Intermédiaire')

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Avancé')!
      .trigger('click')
    profileStore.profile = { ...loaded, level: 'beginner' }
    await wrapper.vm.$nextTick()
    expect(pressed()).toBe('Avancé')
  })

  it('une ligne ouvre la page du thème', () => {
    const { pinia } = setupGame()
    const wrapper = mountScreen(ThemesView, pinia)
    const targets = wrapper.findAllComponents(RouterLinkStub).map((l) => l.props('to'))
    expect(targets).toContainEqual({ name: 'theme', params: { themeId: TRAVEL } })
  })
})
