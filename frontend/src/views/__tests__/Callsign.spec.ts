// Indicatif radio, d'un écran à l'autre : le choix sur la page du thème et dans les réglages, et
// l'indicatif qui ne change pas en cours de route.
import { flushPromises, RouterLinkStub } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ListeningQuiz, WordCards } from '@/activities'
import type { Theme } from '@/core/levels'
import type { Profile } from '@/services/api'

import PlayView from '../PlayView.vue'
import SessionView from '../SessionView.vue'
import MeSettings from '../settings/MeSettings.vue'
import ThemeView from '../ThemeView.vue'
import { memoryStorage, mountScreen, setupGame, TRAVEL } from './gameFixture'

const PILOT = 'fighter-pilot'
const route = { params: {} as Record<string, string>, query: {} as Record<string, string> }

vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRoute: () => route,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))

vi.mock('virtual:pwa-register', () => ({ registerSW: () => vi.fn() }))

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  route.params = { themeId: PILOT }
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

/** Stores prêts, `save` sans réseau. */
function setup(profile: Partial<Profile>) {
  const fixture = setupGame(profile)
  const store = fixture.profileStore
  store.save = vi.fn(async (changes) => {
    store.profile = { ...store.profile!, ...changes }
  }) as typeof store.save
  return { ...fixture, store }
}

const CHOICE = '[aria-label="Indicatif"]'
const pressed = (group: { findAll: (s: string) => { text(): string }[] }) =>
  group.findAll('[aria-pressed="true"]').map((b) => b.text())

describe('page du thème', () => {
  it('propose le choix à la première ouverture, Ninja déjà sélectionné, sans rien bloquer', () => {
    const { pinia } = setup({})
    const wrapper = mountScreen(ThemeView, pinia)
    expect(wrapper.findAll(`${CHOICE} button`)).toHaveLength(9)
    expect(pressed(wrapper.get(CHOICE))).toEqual(['Ninja'])
    const links = wrapper.findAllComponents(RouterLinkStub).map((l) => l.props('to'))
    expect(links).toContain(`/play/${PILOT}/words`)
  })

  it('enregistre le choix, puis le rappelle, et « Changer » le rouvre sur place', async () => {
    const { pinia, store } = setup({})
    const wrapper = mountScreen(ThemeView, pinia)
    await wrapper.get(`${CHOICE} button`).trigger('click')
    expect(store.save).not.toHaveBeenCalled()
    await wrapper.get('.callsign .btn, .callsign > button').trigger('click')
    await flushPromises()
    expect(store.save).toHaveBeenCalledWith({ callsign: 'archer' })
    expect(wrapper.find(CHOICE).exists()).toBe(false)
    expect(wrapper.get('.reminder').text()).toContain('Archer one')
    await wrapper.get('.reminder button').trigger('click')
    expect(pressed(wrapper.get(CHOICE))).toEqual(['Archer'])
    await wrapper.findAll(`${CHOICE} button`)[1]!.trigger('click')
    await wrapper.get('.callsign > button').trigger('click')
    await flushPromises()
    expect(store.save).toHaveBeenLastCalledWith({ callsign: 'arctic' })
    expect(wrapper.get('.reminder').text()).toContain('Arctic one')
  })

  it('une patrouille retirée de la liste repropose le choix', () => {
    const { pinia } = setup({ callsign: 'retired' })
    expect(pressed(mountScreen(ThemeView, pinia).get(CHOICE))).toEqual(['Ninja'])
  })

  it('un autre thème n’en parle pas', () => {
    route.params = { themeId: TRAVEL }
    const { pinia } = setup({})
    expect(mountScreen(ThemeView, pinia).text()).not.toContain('indicatif')
  })
})

describe('réglages', () => {
  it('change l’indicatif', async () => {
    const { pinia, store } = setup({ callsign: 'blade', activeThemes: [PILOT] })
    const wrapper = mountScreen(MeSettings, pinia)
    const group = wrapper.get('#indicatif')
    expect(pressed(group)).toEqual(['Blade'])
    expect(group.text()).toContain('Blade two')
    await group
      .findAll('button')
      .find((b) => b.text() === 'Gordon')!
      .trigger('click')
    expect(store.save).toHaveBeenCalledWith({ callsign: 'gordon' })
  })

  it('sans thème qui le dise à bord, aucun réglage d’indicatif', () => {
    const { pinia } = setup({ callsign: 'blade', activeThemes: [TRAVEL] })
    const wrapper = mountScreen(MeSettings, pinia)
    expect(wrapper.text()).toContain('Niveau')
    expect(wrapper.text()).not.toContain('indicatif')
  })
})

describe('changé en cours de route, depuis un autre appareil', () => {
  const says = (theme: Theme, name: string) => JSON.stringify(theme).includes(`${name} one`)

  it('une activité garde l’indicatif de son départ', async () => {
    route.params = { themeId: PILOT, activity: 'words' }
    const { pinia, store } = setup({ callsign: 'archer' })
    const wrapper = mountScreen(PlayView, pinia)
    const before = wrapper.getComponent(WordCards).props('theme') as Theme
    expect(says(before, 'Archer')).toBe(true)
    await store.save({ callsign: 'blade' })
    await flushPromises()
    expect(wrapper.getComponent(WordCards).props('theme')).toBe(before)
  })

  it('une séance aussi, d’une étape à l’autre', async () => {
    const { pinia, store, game } = setup({ callsign: 'archer', activeThemes: [PILOT] })
    game.record = vi.fn(async () => undefined) as unknown as typeof game.record
    const wrapper = mountScreen(SessionView, pinia)
    await wrapper
      .findAll('button')
      .find((b) => /embarqu|décoll|commencer/i.test(b.text()))!
      .trigger('click')
    const first = wrapper.getComponent(WordCards)
    expect(says(first.props('theme') as unknown as Theme, 'Archer')).toBe(true)
    await store.save({ callsign: 'blade' })
    first.vm.$emit('done', { summary: 'Mots' })
    await flushPromises()
    const next = wrapper.getComponent(ListeningQuiz).props('theme') as Theme
    expect(says(next, 'Archer')).toBe(true)
    expect(says(next, 'Blade')).toBe(false)
  })
})
