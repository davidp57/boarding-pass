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
  it('montre tout le catalogue, les thèmes à bord en premier avec leur pastille', () => {
    const { pinia } = setupGame({ activeThemes: [TRAVEL] })
    const wrapper = mountScreen(ThemesView, pinia)

    expect(wrapper.findAll('.rows li')).toHaveLength(themes.length)
    // Rien à basculer ici : chaque ligne annonce son lien
    expect(wrapper.find('button.status').exists()).toBe(false)
    expect(wrapper.find('[aria-pressed]').exists()).toBe(false)
    expect(wrapper.findAll('.rows .go')).toHaveLength(themes.length)
    expect(wrapper.findAll('.rows .status')).toHaveLength(1)
    const first = wrapper.get('.rows li')
    expect(first.text()).toContain('À bord')
    expect(first.getComponent(RouterLinkStub).props('to')).toEqual({
      name: 'theme',
      params: { themeId: TRAVEL },
    })
  })

  it('montre les niveaux de chaque thème, ceux à venir en attente', () => {
    const { pinia } = setupGame()
    const wrapper = mountScreen(ThemesView, pinia)
    const first = wrapper.get('.rows li')
    expect(first.findAll('.levels i').map((i) => i.text())).toEqual(['A1', 'A2', 'B1'])
    const theme = themes[0]!
    const off = first.findAll('.levels i.off').map((i) => i.text())
    expect(off).toEqual(
      (['intermediate', 'advanced', 'beginner'] as const)
        .filter((level) => !theme.levels[level])
        .map((level) => ({ beginner: 'A1', intermediate: 'A2', advanced: 'B1' })[level])
        .sort(),
    )
    expect(first.get('.levels').attributes('aria-label')).toMatch(/^Niveaux : Débutant/)
  })

  it('sous chaque destination, l’accroche du thème', () => {
    const { pinia } = setupGame()
    const subtitles = mountScreen(ThemesView, pinia)
      .findAll('.rows small')
      .map((s) => s.text())
    expect(subtitles).toEqual(themes.map((t) => t.tagline))
  })

  it('une ligne ouvre la page du thème', () => {
    const { pinia } = setupGame()
    const wrapper = mountScreen(ThemesView, pinia)
    const targets = wrapper.findAllComponents(RouterLinkStub).map((l) => l.props('to'))
    expect(targets).toContainEqual({ name: 'theme', params: { themeId: TRAVEL } })
  })
})
