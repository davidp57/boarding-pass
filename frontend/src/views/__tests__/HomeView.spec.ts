import { RouterLinkStub } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { celebrate } from '@/components/ui/confetti'
import type { SessionPlan } from '@/core/session'
import { writeSavedSession } from '@/services/savedSession'

import HomeView from '../HomeView.vue'
import { event, memoryStorage, mountScreen, said, setupGame, TODAY, TRAVEL } from './gameFixture'

vi.mock('virtual:pwa-register', () => ({ registerSW: () => vi.fn() }))
vi.mock('@/components/ui/confetti', () => ({ celebrate: vi.fn() }))

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.mocked(celebrate).mockClear()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

function fields(wrapper: ReturnType<typeof mountScreen>): Record<string, string> {
  return Object.fromEntries(
    wrapper.findAll('.field').map((f) => [f.get('dt').text(), f.get('dd').text()]),
  )
}

describe('HomeView', () => {
  it('séance en pause : « Reprendre » prend la place du bouton principal', () => {
    const main = (wrapper: ReturnType<typeof mountScreen>) =>
      wrapper.findAll('.body .bp-btn--primary').map((b) => b.text())
    const { pinia } = setupGame({ activeThemes: [TRAVEL] })
    expect(main(mountScreen(HomeView, pinia))).toEqual(['Lancer une séance de 10 minutes'])

    const step = { kind: 'words', themeId: TRAVEL, wordIds: ['hello'], seconds: 60 }
    writeSavedSession('7', {
      version: 1,
      day: TODAY,
      plan: {
        themeId: TRAVEL,
        level: 'beginner',
        exhausted: false,
        seconds: 120,
        steps: [step, step],
      } as SessionPlan,
      callsign: null,
      silent: false,
      done: ['1 mot dit'],
      marks: [1, 2],
      spans: [{ from: 1, to: 2 }],
    })
    const paused = mountScreen(HomeView, pinia)
    expect(main(paused)).toEqual(['Reprendre ma séance'])
    expect(paused.text()).toContain('Lancer une séance de 10 minutes')
  })

  it('débutant à 0 XP : carte de niveau 1, série à zéro, joker disponible', () => {
    const { pinia } = setupGame()
    const wrapper = mountScreen(HomeView, pinia)

    expect(wrapper.get('h1').text()).toBe('Hello, you')
    expect(wrapper.text()).toContain("Prêt·e pour l'embarquement\u00a0?")
    expect(fields(wrapper)).toEqual({ 'Passager·e': 'you', Niveau: '1', Titre: 'Touriste' })
    expect(wrapper.text()).toContain('0 XP')
    expect(wrapper.text()).toContain('encore 100 XP pour Voyageur·se')
    expect(wrapper.get('[role="img"]').attributes('aria-label')).toBe('Série de 0 jour')
    expect(wrapper.text()).toContain('Joker de la semaine disponible')
    // Sans thème à bord, la carte part vers l'anglais en général
    expect(wrapper.text()).toContain('ENG')
    // Sans thème, pas de mission : aucune ne serait faisable
    expect(wrapper.findAll('.missions li')).toHaveLength(0)
    expect(wrapper.find('#h-rewards').exists()).toBe(false)
  })

  it('accorde la carte au profil et vise le premier thème à bord', () => {
    const { pinia } = setupGame(
      { genre: 'f', activeThemes: [TRAVEL] },
      ['hello', 'please', 'thank-you', 'room', 'key'].map((w) => said(TODAY, w)),
    )
    const wrapper = mountScreen(HomeView, pinia)

    expect(wrapper.text()).toContain("Prête pour l'embarquement\u00a0?")
    expect(fields(wrapper)['Passagère']).toBe('you')
    expect(wrapper.text()).toContain('VOY')
    // 5 mots (15 XP) et le bonus des 5 mots (10 XP)
    expect(wrapper.text()).toContain('25 XP')
    expect(wrapper.text()).toContain('encore 75 XP pour Voyageuse')
  })

  it('série cassée : retour à zéro, le joker de la semaine a déjà servi', () => {
    // Joué du 10 au 12, puis plus rien : le joker de la semaine du 14 sauve le 14 seulement
    const { pinia, game } = setupGame({}, [
      said('2026-12-10', 'hello'),
      said('2026-12-11', 'please'),
      said('2026-12-12', 'room'),
    ])
    const wrapper = mountScreen(HomeView, pinia)

    expect(game.state?.streak.current).toBe(0)
    expect(wrapper.get('[role="img"]').attributes('aria-label')).toBe('Série de 0 jour')
    expect(wrapper.text()).toContain('Joker de la semaine utilisé')
  })

  it('compte les missions faites', () => {
    const words = ['hello', 'please', 'thank-you', 'room', 'key', 'night', 'map', 'taxi', 'hotel']
    const { pinia, game } = setupGame(
      { activeThemes: [TRAVEL] },
      [...words, 'floor'].map((w) => said(TODAY, w)),
    )
    const wrapper = mountScreen(HomeView, pinia)
    const done = game.state!.missions.filter((m) => m.done).length

    expect(done).toBeGreaterThan(0)
    expect(wrapper.findAll('.missions li.done')).toHaveLength(done)
    expect(wrapper.text()).toContain(`${done}/${game.state!.missions.length}`)
  })

  it('récompense franchie : animée une fois, puis réclamée par reward_claimed', async () => {
    const { pinia, game } = setupGame(
      {
        rewards: [
          { id: 'cine', label: 'Ciné à deux', xp: 20 },
          { id: 'resto', label: 'Soirée resto', xp: 1000 },
        ],
      },
      ['hello', 'please', 'room', 'key', 'night'].map((w) => said(TODAY, w)),
    )
    const record = vi.spyOn(game, 'record').mockResolvedValue()
    const wrapper = mountScreen(HomeView, pinia)

    const unlocked = wrapper.get('.reward.unlocked')
    expect(unlocked.text()).toContain('Ciné à deux')
    expect(unlocked.classes()).toContain('fresh')
    expect(unlocked.text()).toContain('Débloquée')
    expect(celebrate).toHaveBeenCalledWith('big')
    // La suivante, à venir, avec son seuil
    expect(wrapper.text()).toContain('À 1000 XP, encore 975 XP')

    await unlocked.get('button').trigger('click')
    const confirm = wrapper.findAll('button').find((b) => b.text() === 'Réclamer Ciné à deux')!
    await confirm.trigger('click')
    expect(record).toHaveBeenCalledWith('reward_claimed', { rewardId: 'cine' })

    // Revenir sur l'écran ne rejoue pas l'animation
    wrapper.unmount()
    vi.mocked(celebrate).mockClear()
    const again = mountScreen(HomeView, pinia)
    expect(again.get('.reward.unlocked').classes()).not.toContain('fresh')
    expect(celebrate).not.toHaveBeenCalled()
  })

  it('nouvel appareil : le journal arrive après le profil, rien ne rejoue', async () => {
    // Le profil est là, le journal pas encore : aucune récompense n'est débloquée
    const { pinia, game } = setupGame({ rewards: [{ id: 'cine', label: 'Ciné à deux', xp: 20 }] })
    const wrapper = mountScreen(HomeView, pinia)
    // Puis le journal des autres appareils : le seuil a été franchi le 15
    game.events = ['hello', 'please', 'room', 'key', 'night'].map((w) => said('2026-12-15', w))
    await wrapper.vm.$nextTick()

    expect(wrapper.get('.reward.unlocked').classes()).not.toContain('fresh')
    expect(celebrate).not.toHaveBeenCalled()
  })

  it('une récompense réclamée quitte l’accueil', () => {
    const { pinia } = setupGame({ rewards: [{ id: 'cine', label: 'Ciné à deux', xp: 20 }] }, [
      ...['hello', 'please', 'room', 'key', 'night'].map((w) => said(TODAY, w)),
      event(TODAY, 'reward_claimed', { rewardId: 'cine' }),
    ])
    const wrapper = mountScreen(HomeView, pinia)
    expect(wrapper.find('#h-rewards').exists()).toBe(false)
  })

  it('Mes thèmes : chaque thème à bord mène à ses exercices', () => {
    const { pinia } = setupGame({ activeThemes: [TRAVEL, 'retiré-du-catalogue'] })
    const wrapper = mountScreen(HomeView, pinia)
    const mine = wrapper.get('[aria-labelledby="h-mine"]')
    expect(mine.findAll('.mine li')).toHaveLength(1)
    expect(mine.text()).toContain('Voyage')
    const targets = mine
      .findAllComponents(RouterLinkStub)
      .map((l: { props: (k: string) => unknown }) => l.props('to'))
    expect(targets).toContainEqual({ name: 'theme', params: { themeId: TRAVEL } })
  })

  it('Mes thèmes : sans thème à bord, renvoie à la liste des thèmes', () => {
    const { pinia } = setupGame()
    const wrapper = mountScreen(HomeView, pinia)
    const mine = wrapper.get('[aria-labelledby="h-mine"]')
    expect(mine.find('.mine').exists()).toBe(false)
    const targets = mine
      .findAllComponents(RouterLinkStub)
      .map((l: { props: (k: string) => unknown }) => l.props('to'))
    expect(targets).toEqual([{ name: 'themes' }])
  })

  it('mène à la séance et aux réglages', () => {
    const { pinia } = setupGame({ activeThemes: [TRAVEL] })
    const wrapper = mountScreen(HomeView, pinia)
    const targets = wrapper.findAllComponents(RouterLinkStub).map((l) => l.props('to'))
    expect(targets).toContainEqual({ name: 'session' })
    expect(targets).toContainEqual({ name: 'settings' })
  })

  it('sans thème à bord, propose d’en choisir au lieu d’une séance vide', () => {
    const { pinia } = setupGame()
    const wrapper = mountScreen(HomeView, pinia)
    const targets = wrapper.findAllComponents(RouterLinkStub).map((l) => l.props('to'))
    expect(targets).not.toContainEqual({ name: 'session' })
    expect(wrapper.text()).toContain('Choisir mes thèmes')
  })
})
