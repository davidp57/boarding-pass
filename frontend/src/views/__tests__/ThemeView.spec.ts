import { RouterLinkStub } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import ThemeView from '../ThemeView.vue'
import { mountScreen, said, setupGame, TODAY, TRAVEL } from './gameFixture'

const route = { params: { themeId: TRAVEL } as Record<string, string> }

vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRoute: () => route,
}))

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
  route.params.themeId = TRAVEL
})

function targets(wrapper: ReturnType<typeof mountScreen>): unknown[] {
  return wrapper.findAllComponents(RouterLinkStub).map((l) => l.props('to'))
}

describe('ThemeView', () => {
  it('lie chaque activité à sa route', () => {
    const { pinia } = setupGame()
    const links = targets(mountScreen(ThemeView, pinia))

    for (const activity of ['words', 'quiz', 'quiz-reverse'])
      expect(links).toContain(`/play/${TRAVEL}/${activity}`)
    expect(links).toContain(`/play/${TRAVEL}/gaps?dialogue=seoul-check-in`)
    expect(links).toContain(`/play/${TRAVEL}/scene?dialogue=seoul-check-in`)
    expect(links).toContain(`/challenge/${TRAVEL}`)
    expect(links).toContain(`/themes/${TRAVEL}/sheet`)
    // Une quête n'a ni trous ni scène classique
    expect(links.join(' ')).not.toContain('room-not-ready')
  })

  it('dit combien de mots du thème sont déjà dits', () => {
    const { pinia } = setupGame({}, [said(TODAY, 'hello'), said(TODAY, 'room')])
    const wrapper = mountScreen(ThemeView, pinia)
    expect(wrapper.text()).toContain('26 mots à dire, 2 déjà dits')
  })

  it('met le thème à bord', async () => {
    const { pinia, profileStore } = setupGame()
    const save = vi.spyOn(profileStore, 'save').mockResolvedValue()
    const wrapper = mountScreen(ThemeView, pinia)

    const toggle = wrapper.get('[role="switch"]')
    expect(toggle.attributes('aria-checked')).toBe('false')
    await toggle.trigger('click')
    expect(save).toHaveBeenCalledWith({ activeThemes: [TRAVEL] })
  })

  it('renvoie vers le catalogue quand le thème n’existe plus', () => {
    route.params.themeId = 'gone'
    const { pinia } = setupGame()
    const wrapper = mountScreen(ThemeView, pinia)
    expect(wrapper.text()).toContain('Ce thème n’est plus au catalogue.')
    expect(targets(wrapper)).toContainEqual({ name: 'themes' })
  })
})
