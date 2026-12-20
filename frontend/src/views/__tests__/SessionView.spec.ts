import { RouterLinkStub } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import SessionView from '../SessionView.vue'
import { event, mountScreen, said, setupGame, TODAY, TRAVEL } from './gameFixture'

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('SessionView', () => {
  it('annonce la séance et renvoie vers les thèmes ou l’accueil', () => {
    const { pinia } = setupGame()
    const wrapper = mountScreen(SessionView, pinia)

    expect(wrapper.get('h1').text()).toBe('Ta séance se prépare')
    expect(wrapper.findAll('.plan li')).toHaveLength(5)
    const targets = wrapper.findAllComponents(RouterLinkStub).map((l) => l.props('to'))
    expect(targets).toContainEqual({ name: 'themes' })
    expect(targets).toContainEqual({ name: 'home' })
  })

  it('compte les révisions dues', () => {
    const { pinia } = setupGame({ activeThemes: [TRAVEL] }, [
      said('2026-12-18', 'hello'),
      event('2026-12-19', 'word_reviewed', { themeId: TRAVEL, wordId: 'please', ok: false }),
      said(TODAY, 'room'),
    ])
    const wrapper = mountScreen(SessionView, pinia)
    expect(wrapper.text()).toMatch(/\d+ à revoir aujourd’hui/)
  })
})
