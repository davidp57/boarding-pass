import { RouterLinkStub } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { themes } from '@/content/themes'

import ThemesView from '../ThemesView.vue'
import { mountScreen, setupGame, TRAVEL } from './gameFixture'

/** Bouton de statut d'un thème : son nom commence par le statut affiché. */
function status(wrapper: ReturnType<typeof mountScreen>, title: string) {
  return wrapper
    .findAll('button.status')
    .find((b) => b.attributes('aria-label')?.endsWith(`: ${title}`))!
}

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('ThemesView', () => {
  it('montre les thèmes du niveau du profil, à bord ou disponibles', () => {
    const { pinia } = setupGame({ activeThemes: [TRAVEL] })
    const wrapper = mountScreen(ThemesView, pinia)

    const beginner = themes.filter((t) => t.level === 'beginner')
    expect(wrapper.findAll('.rows li')).toHaveLength(beginner.length)
    const travel = status(wrapper, themes.find((t) => t.id === TRAVEL)!.title)
    expect(travel.attributes('aria-pressed')).toBe('true')
    expect(travel.attributes('aria-label')).toMatch(/^À bord : /)
    expect(travel.text()).toBe('À bord')
    expect(wrapper.text()).toContain('1 destination à bord')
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

  it('met un thème à bord et l’en retire par son statut', async () => {
    const { pinia, profileStore } = setupGame({ activeThemes: [TRAVEL] })
    const save = vi.spyOn(profileStore, 'save').mockResolvedValue()
    const wrapper = mountScreen(ThemesView, pinia)
    const other = themes.find((t) => t.level === 'beginner' && t.id !== TRAVEL)!

    await status(wrapper, other.title).trigger('click')
    expect(save).toHaveBeenLastCalledWith({ activeThemes: [TRAVEL, other.id] })

    const travel = themes.find((t) => t.id === TRAVEL)!
    await status(wrapper, travel.title).trigger('click')
    expect(save).toHaveBeenLastCalledWith({ activeThemes: [] })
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

  it('ne bascule rien tant que le profil n’est pas chargé', async () => {
    const { pinia, profileStore } = setupGame()
    const save = vi.spyOn(profileStore, 'save').mockResolvedValue()
    profileStore.profile = null
    const wrapper = mountScreen(ThemesView, pinia)
    await wrapper.get('button.status').trigger('click')
    expect(save).not.toHaveBeenCalled()
  })

  it('une ligne ouvre la page du thème', () => {
    const { pinia } = setupGame()
    const wrapper = mountScreen(ThemesView, pinia)
    const targets = wrapper.findAllComponents(RouterLinkStub).map((l) => l.props('to'))
    expect(targets).toContainEqual({ name: 'theme', params: { themeId: TRAVEL } })
  })
})
