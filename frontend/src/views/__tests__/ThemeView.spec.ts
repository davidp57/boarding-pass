import { RouterLinkStub } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import ThemeView from '../ThemeView.vue'
import { mountScreen, said, setupGame, TODAY, TRAVEL } from './gameFixture'

const route = {
  params: { themeId: TRAVEL } as Record<string, string>,
  query: {} as Record<string, string>,
}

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
    // Une quête n'a ni trous ni scène classique : elle ne se lance qu'en quête
    expect(links.filter((l) => String(l).includes('room-not-ready'))).toEqual([
      `/play/${TRAVEL}/quest?dialogue=room-not-ready`,
    ])
  })

  it('lie les activités côté jeu que le thème contient, et seulement elles', () => {
    const { pinia } = setupGame()
    const wrapper = mountScreen(ThemeView, pinia)
    const links = targets(wrapper)
    expect(links).toContain(`/play/${TRAVEL}/couch`)
    // Le thème Voyage n'a pas de chat de jeu
    expect(links.join(' ')).not.toContain('/chat')
    expect(wrapper.text()).toContain('0/5 fins découvertes')

    route.params.themeId = 'diablo4-coop'
    const diablo = targets(mountScreen(ThemeView, pinia))
    expect(diablo).toContain('/play/diablo4-coop/chat?chat=dungeon-run')
    expect(diablo).toContain('/play/diablo4-coop/quest?dialogue=village-cellar')
  })

  it('ne propose une scène sans trou qu’en scène jouée', () => {
    route.params.themeId = 'restaurant-cafe'
    const { pinia } = setupGame({ level: 'intermediate' })
    const links = targets(mountScreen(ThemeView, pinia)).map(String)
    // « wrong-dish » est une scène à choix, sans trou : le dialogue à trous l'afficherait à plat
    expect(links.filter((l) => l.includes('dialogue=wrong-dish'))).toEqual([
      '/play/restaurant-cafe/scene?dialogue=wrong-dish',
    ])
    expect(links).toContain('/play/restaurant-cafe/gaps?dialogue=phone-booking')
  })

  it('dit combien de mots du thème sont déjà dits', () => {
    const { pinia } = setupGame({}, [said(TODAY, 'hello'), said(TODAY, 'room')])
    const wrapper = mountScreen(ThemeView, pinia)
    expect(wrapper.text()).toContain('26 mots à dire, 2 déjà dits')
  })

  it('ne propose plus de mettre le thème à bord : c’est dans les réglages', () => {
    const { pinia } = setupGame()
    const wrapper = mountScreen(ThemeView, pinia)
    expect(wrapper.find('[role="switch"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('À bord')
  })

  it('renvoie vers le catalogue quand le thème n’existe plus', () => {
    route.params.themeId = 'gone'
    const { pinia } = setupGame()
    const wrapper = mountScreen(ThemeView, pinia)
    expect(wrapper.text()).toContain('Ce thème n’est plus au catalogue.')
    expect(targets(wrapper)).toContainEqual({ name: 'themes' })
  })
})
