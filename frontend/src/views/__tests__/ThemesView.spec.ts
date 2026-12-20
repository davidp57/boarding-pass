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
  it('montre les thèmes du niveau du profil, à bord ou disponibles', () => {
    const { pinia } = setupGame({ activeThemes: [TRAVEL] })
    const wrapper = mountScreen(ThemesView, pinia)

    const beginner = themes.filter((t) => t.level === 'beginner')
    expect(wrapper.findAll('.rows li')).toHaveLength(beginner.length)
    const status = wrapper.get(
      `[aria-label="${themes.find((t) => t.id === TRAVEL)!.title} : à bord"]`,
    )
    expect(status.attributes('aria-pressed')).toBe('true')
    expect(status.text()).toBe('À bord')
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

    await wrapper.get(`[aria-label="${other.title} : à bord"]`).trigger('click')
    expect(save).toHaveBeenLastCalledWith({ activeThemes: [TRAVEL, other.id] })

    const travel = themes.find((t) => t.id === TRAVEL)!
    await wrapper.get(`[aria-label="${travel.title} : à bord"]`).trigger('click')
    expect(save).toHaveBeenLastCalledWith({ activeThemes: [] })
  })

  it('une ligne ouvre la page du thème', () => {
    const { pinia } = setupGame()
    const wrapper = mountScreen(ThemesView, pinia)
    const targets = wrapper.findAllComponents(RouterLinkStub).map((l) => l.props('to'))
    expect(targets).toContainEqual({ name: 'theme', params: { themeId: TRAVEL } })
  })
})
