import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import ProgressView from '../ProgressView.vue'
import { event, memoryStorage, mountScreen, said, setupGame, TODAY, TRAVEL } from './gameFixture'

vi.mock('@/components/ui/confetti', () => ({ celebrate: vi.fn() }))
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRoute: () => ({ hash: '' }),
}))

beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

/** Joué du 14 au 20, sauf le 17 : sauvé par le joker de la semaine. */
const week = ['14', '15', '16', '18', '19', '20'].map((d, i) =>
  said(`2026-12-${d}`, ['hello', 'please', 'room', 'key', 'night', 'map'][i]!),
)

describe('ProgressView', () => {
  it('débutant à 0 XP : passeport vierge, boîtes vides, pas de série', () => {
    const { pinia } = setupGame()
    const wrapper = mountScreen(ProgressView, pinia)

    expect(wrapper.get('.stats').text()).toContain('0')
    expect(wrapper.text()).toContain('Ton passeport est vierge')
    expect(wrapper.text()).toContain('11 tampons à obtenir')
    expect(wrapper.text()).toContain('Dis ton premier mot : il entre en boîte 1')
    expect(wrapper.text()).toContain('Pas de série en cours')
    expect(wrapper.find('.cell.on').exists()).toBe(false)
    expect(wrapper.find('#h-bonus').exists()).toBe(false)
  })

  it('tamponne les badges obtenus, avec leur date', () => {
    const { pinia } = setupGame({}, week)
    const wrapper = mountScreen(ProgressView, pinia)

    const stamps = wrapper.findAll('.stamp').map((s) => s.attributes('aria-label'))
    expect(stamps).toContain('Tampon : 1er mot, 14 déc. 2026')
    expect(stamps).toContain('Tampon : 3 jours, 16 déc. 2026')
    expect(wrapper.text()).toContain('9 tampons à obtenir')
  })

  it('range les mots par boîte Leitner', () => {
    const { pinia } = setupGame({ activeThemes: [TRAVEL] }, [
      said('2026-12-18', 'hello'),
      said('2026-12-18', 'please'),
      event('2026-12-19', 'word_reviewed', { themeId: TRAVEL, wordId: 'hello', ok: true }),
    ])
    const wrapper = mountScreen(ProgressView, pinia)
    const boxes = wrapper.findAll('.boxes > li')

    expect(boxes[0]!.text()).toContain('1 mot')
    expect(boxes[0]!.text()).toContain('please')
    expect(boxes[1]!.text()).toContain('1 mot')
    expect(boxes[1]!.text()).toContain('hello')
  })

  it('marque la série et le jour sauvé par le joker', () => {
    const { pinia } = setupGame({}, week)
    const wrapper = mountScreen(ProgressView, pinia)

    expect(wrapper.text()).toContain('Série de 6 jours, aujourd’hui compris.')
    expect(wrapper.findAll('.cell.on')).toHaveLength(6)
    const joker = wrapper.get('.cell.joker')
    expect(joker.attributes('aria-label')).toContain('17 décembre')
    expect(joker.attributes('aria-label')).toContain('sauvé par un joker')
    expect(wrapper.get('.cell.today').attributes('aria-label')).toContain("aujourd'hui")
    expect(wrapper.text()).toContain('Joker de la semaine utilisé')
  })

  it('série cassée : invitation à relancer, jours joués toujours marqués', () => {
    const { pinia } = setupGame({}, [said('2026-12-01', 'hello'), said('2026-12-02', 'please')])
    const wrapper = mountScreen(ProgressView, pinia)

    expect(wrapper.text()).toContain(
      'Pas de série en cours : une activité aujourd’hui en lance une.',
    )
    const played = wrapper.findAll('.cell.on').map((cell) => cell.attributes('aria-label'))
    expect(played).toEqual([
      expect.stringContaining('1 décembre'),
      expect.stringContaining('2 décembre'),
    ])
  })

  it('liste les records de vitesse et les fins de quête découvertes', () => {
    const { pinia } = setupGame({}, [
      event('2026-12-18', 'sprint_said', { themeId: TRAVEL, wordId: 'hello', ms: 1400 }),
      event('2026-12-19', 'sprint_said', { themeId: TRAVEL, wordId: 'hello', ms: 1100 }),
      event('2026-12-19', 'sprint_said', {
        themeId: TRAVEL,
        wordId: 'breakfast',
        ms: 2500,
        sentence: true,
      }),
      event(TODAY, 'quest_completed', {
        themeId: TRAVEL,
        dialogueId: 'room-not-ready',
        endingId: 'map-end',
      }),
    ])
    const wrapper = mountScreen(ProgressView, pinia)
    const bonus = wrapper.get('.lines').text()
    // Chaque record montre le texte chronométré
    expect(bonus).toContain('Is breakfast included?')
    expect(bonus).toContain('2,5 s')

    expect(bonus).toContain('hello')
    expect(bonus).toContain('1,1 s')
    expect(bonus).toContain("La chambre n'est pas prête")
    expect(bonus).toContain('1/5 fins')
  })

  it('récompenses : réclamée, débloquée à réclamer, à venir avec son seuil', () => {
    const { pinia } = setupGame(
      {
        rewards: [
          { id: 'glace', label: 'Une glace', xp: 5 },
          { id: 'cine', label: 'Ciné à deux', xp: 10 },
          { id: 'resto', label: 'Soirée resto', xp: 1000 },
        ],
      },
      [...week, event(TODAY, 'reward_claimed', { rewardId: 'glace' })],
    )
    const wrapper = mountScreen(ProgressView, pinia)

    expect(wrapper.get('.reward.claimed').text()).toContain('Réclamée le 20 déc.')
    expect(wrapper.get('.reward.unlocked').text()).toContain('Ciné à deux')
    expect(wrapper.text()).toContain('À 1000 XP, encore 982 XP')
  })

  it('exporte le journal et le profil en JSON', async () => {
    const events = [said(TODAY, 'hello')]
    const { pinia } = setupGame({}, events)
    let blob: Blob | undefined
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: (b: Blob) => ((blob = b), 'blob:export'),
      revokeObjectURL: () => {},
    })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const wrapper = mountScreen(ProgressView, pinia)

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Exporter ma progression')!
      .trigger('click')

    expect(click).toHaveBeenCalled()
    const data = JSON.parse(await blob!.text())
    expect(data.format).toBe('boarding-pass-progression')
    expect(data.events).toEqual(events)
    expect(data.profile.displayName).toBe('you')
  })
})
