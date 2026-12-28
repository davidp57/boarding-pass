import { RouterLinkStub } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import ThemeView from '../ThemeView.vue'
import { dismissToast, toasts } from '@/components/ui/toasts'
import { themes } from '@/content/themes'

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
  for (const t of toasts.value) dismissToast(t.id)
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
    expect(wrapper.text()).toContain('5 fins à découvrir')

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

  it('dit où en est chaque activité : les mots déjà dits, le reste nouveau', () => {
    const { pinia } = setupGame({}, [said(TODAY, 'hello'), said(TODAY, 'room')])
    const wrapper = mountScreen(ThemeView, pinia)
    const row = (title: string) =>
      wrapper.findAll('.act').find((a) => a.get('strong').text() === title)!
    expect(row('Mots').get('.progress').text().replace(/\s+/g, ' ')).toBe('En cours 2 sur 26')
    expect(row('Quiz d’écoute').get('.progress').text()).toBe('Nouveau')
  })

  it('conseille par où continuer : les mots, puis le quiz', () => {
    const { pinia, game } = setupGame()
    const wrapper = mountScreen(ThemeView, pinia)
    const button = () => wrapper.get('.go-on').getComponent(RouterLinkStub)
    expect(button().text()).toBe('Commencer : mots à dire')
    expect(button().props('to')).toBe(`/play/${TRAVEL}/words`)

    const words = themes.find((t) => t.id === TRAVEL)!.levels.beginner!.words
    game.events = words.map((w) => said(TODAY, w.id)) as typeof game.events
    return wrapper.vm.$nextTick().then(() => {
      expect(button().text()).toBe('Continuer : quiz d’écoute')
      expect(button().props('to')).toBe(`/play/${TRAVEL}/quiz`)
    })
  })

  it('replie les bonus, sans retirer leurs liens', () => {
    const { pinia } = setupGame()
    const bonus = mountScreen(ThemeView, pinia).get('details.bonus')
    expect(bonus.attributes('open')).toBeUndefined()
    expect(targets(bonus as never)).toContain(`/play/${TRAVEL}/couch`)
  })

  it('met le thème à bord, puis le retire', async () => {
    const { pinia, profileStore } = setupGame({ activeThemes: ['kdramas'] })
    const save = vi.spyOn(profileStore, 'save').mockImplementation(async (changes) => {
      profileStore.profile = { ...profileStore.profile!, ...changes }
    })
    const wrapper = mountScreen(ThemeView, pinia)
    const button = wrapper.get('.go-on button')
    expect(button.text()).toBe('Mettre à bord')
    await button.trigger('click')
    expect(save).toHaveBeenLastCalledWith({ activeThemes: ['kdramas', TRAVEL] })
    expect(button.text()).toBe('Retirer de mes séances')
    await button.trigger('click')
    expect(save).toHaveBeenLastCalledWith({ activeThemes: ['kdramas'] })
  })

  it('garde au moins un thème à bord', async () => {
    const { pinia, profileStore } = setupGame({ activeThemes: [TRAVEL] })
    const save = vi.spyOn(profileStore, 'save').mockResolvedValue()
    await mountScreen(ThemeView, pinia).get('.go-on button').trigger('click')
    expect(save).not.toHaveBeenCalled()
    expect(toasts.value.map((t) => t.text)).toEqual(['Garde au moins un thème à bord.'])
  })

  it('renvoie vers le catalogue quand le thème n’existe plus', () => {
    route.params.themeId = 'gone'
    const { pinia } = setupGame()
    const wrapper = mountScreen(ThemeView, pinia)
    expect(wrapper.text()).toContain('Ce thème n’est plus au catalogue.')
    expect(targets(wrapper)).toContainEqual({ name: 'themes' })
  })
})
