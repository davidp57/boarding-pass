import { flushPromises, RouterLinkStub } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getActivePinia } from 'pinia'
import { reactive } from 'vue'

import { GapDialogue, ListeningQuiz, PlayScene, WordCards } from '@/activities'
import { MicButton } from '@/components/voice'
import type { EventType, GameEvent, PayloadByType } from '@/core/events'
import { useAuthStore } from '@/stores/auth'
import * as recorder from '@/services/voice/recorder'
import { applyUpdate, updateAvailable } from '@/services/pwa/register'

import SessionView from '../SessionView.vue'
import { memoryStorage, mountScreen, said, setupGame, TODAY, TRAVEL } from './gameFixture'

const push = vi.fn()
const route = reactive<{ query: Record<string, string> }>({ query: {} })
vi.mock('vue-router', async (original) => ({
  ...(await original<typeof import('vue-router')>()),
  useRouter: () => ({ push }),
  useRoute: () => route,
}))

// jsdom n'a pas de canvas
vi.mock('@/components/ui/confetti', () => ({ celebrate: vi.fn() }))

// Le service worker n'existe pas sous Node : pas de nouvelle version à installer
vi.mock('@/services/pwa/register', async () => {
  const { ref } = await import('vue')
  return { updateAvailable: ref(false), updating: ref(false), applyUpdate: vi.fn() }
})

beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()))
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  push.mockReset()
  route.query = {}
  document.body.innerHTML = ''
})

/**
 * Prépare une séance : `game.record` écrit dans le journal en mémoire, une seconde après
 * l'événement précédent, comme le ferait le vrai journal.
 */
function setup(events: object[] = [], activeThemes = [TRAVEL]) {
  const fixture = setupGame({ activeThemes }, events)
  // Une heure après les événements du fixture (datés à midi)
  let clock = Date.parse(`${TODAY}T13:00:00+01:00`)
  vi.setSystemTime(clock)
  let n = 0
  fixture.game.record = vi.fn(async <T extends EventType>(type: T, payload: PayloadByType[T]) => {
    clock += 1000
    vi.setSystemTime(clock)
    n += 1
    const id = `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`
    const ts = new Date(clock).toISOString()
    fixture.game.events = [...fixture.game.events, { id, ts, type, payload } as GameEvent]
  }) as typeof fixture.game.record
  const tick = () => {
    clock += 1000
    vi.setSystemTime(clock)
  }
  const wrapper = mountScreen(SessionView, fixture.pinia)
  return { ...fixture, wrapper, tick }
}

const ACTIVITIES = [WordCards, ListeningQuiz, GapDialogue, PlayScene]

/** Termine l'activité affichée, comme si l'apprenant allait au bout. */
async function finishStep(wrapper: ReturnType<typeof setup>['wrapper'], summary: string) {
  const activity = ACTIVITIES.map((c) => wrapper.findComponent(c)).find((c) => c.exists())!
  activity.vm.$emit('done', { summary })
  await flushPromises()
}

type Wrapper = ReturnType<typeof setup>['wrapper']

/** Touche la croix, puis `choice` dans la feuille. */
async function leave(wrapper: Wrapper, choice: string) {
  await wrapper.get('[aria-label="Quitter la séance"]').trigger('click')
  await flushPromises()
  await wrapper
    .findAll('dialog button')
    .find((b) => b.text() === choice)!
    .trigger('click')
  await flushPromises()
}

const stepText = (wrapper: Wrapper) => wrapper.get('.flight').attributes('aria-valuetext')
const embark = (wrapper: Wrapper) =>
  wrapper
    .findAll('.actions button')
    .find((b) => b.text() === 'Embarquer')!
    .trigger('click')

describe('SessionView', () => {
  it('sans thème actif, invite à en choisir un', () => {
    const { wrapper } = setup([], [])
    expect(wrapper.get('h1').text()).toBe('Choisis une destination')
    const targets = wrapper.findAllComponents(RouterLinkStub).map((l) => l.props('to'))
    expect(targets).toContainEqual({ name: 'themes' })
  })

  it('montre le programme du jour, avec les révisions dues en tête', () => {
    const { wrapper } = setup([said('2026-12-18', 'hello'), said('2026-12-19', 'passport')])
    expect(wrapper.get('h1').text()).toMatch(/^Ta séance de \d+ min$/)
    const steps = wrapper.findAll('.plan li .what').map((li) => li.text())
    expect(steps[0]).toBe('Révisions')
    expect(steps.slice(1, 3)).toEqual(['Mots nouveaux', 'Quiz d’écoute'])
    expect(steps[steps.length - 1]).toBe('Dis-le en anglais')
  })

  it('enchaîne les étapes sous la barre de vol, puis montre le bilan', async () => {
    const { wrapper, game } = setup()
    await embark(wrapper)
    expect(wrapper.find('[aria-label="Progression de la séance"]').exists()).toBe(true)
    const total = wrapper.findAll('.notch').length
    expect(total).toBe(4)

    // Mots nouveaux : un mot dit rapporte 3 XP
    expect(wrapper.findComponent(WordCards).props('review')).toBe(false)
    await game.record('word_said', { themeId: TRAVEL, wordId: 'hello', ok: true })
    await finishStep(wrapper, '1 mot dit')
    expect(wrapper.get('.flight').attributes('aria-valuetext')).toBe(
      'Étape 2 sur 4 : Quiz d’écoute',
    )
    await finishStep(wrapper, 'Quiz')
    await finishStep(wrapper, 'Dialogue')
    // La production orale finale est le quiz inverse
    expect(wrapper.findComponent(ListeningQuiz).props('reverse')).toBe(true)
    await finishStep(wrapper, 'Fin')

    expect(game.events.map((e) => e.type)).toContain('session_completed')
    expect(wrapper.get('h1').text()).toBe('Séance bouclée !')
    expect(wrapper.get('.sr-only').text()).toBe('3 XP gagnés')
    expect(wrapper.findAll('.lines li').map((li) => li.text())).toContain('1 mot dit+3')
    // Premier mot : le tampon tombe
    expect(wrapper.get('[role="img"][aria-label^="Tampon"]').attributes('aria-label')).toContain(
      '1er mot',
    )
  })

  it('bilan : la nouvelle version s’installe, et l’accueil s’ouvre si rien ne se recharge', async () => {
    let giveUp = (_: false) => {}
    vi.mocked(applyUpdate).mockReturnValue(new Promise((resolve) => (giveUp = resolve)))
    updateAvailable.value = true
    try {
      const { wrapper } = setup()
      await embark(wrapper)
      for (const step of ['Mots', 'Quiz', 'Dialogue', 'Fin']) await finishStep(wrapper, step)
      const home = wrapper.findAll('button').find((b) => b.text() === 'Retour à l’accueil')!
      await home.trigger('click')
      expect(applyUpdate).toHaveBeenCalledTimes(1)
      expect(push).not.toHaveBeenCalled()
      giveUp(false)
      await flushPromises()
      expect(push).toHaveBeenCalledWith({ name: 'home' })
    } finally {
      updateAvailable.value = false
    }
  })

  it('une fin annoncée deux fois par la même activité ne saute pas d’étape', async () => {
    const { wrapper } = setup()
    await embark(wrapper)
    const words = wrapper.findComponent(WordCards)
    words.vm.$emit('done', { summary: 'Mots' })
    words.vm.$emit('done', { summary: 'Mots' })
    await flushPromises()
    expect(wrapper.get('.flight').attributes('aria-valuetext')).toBe(
      'Étape 2 sur 4 : Quiz d’écoute',
    )
  })

  it('abandonner garde les gains et montre le bilan, sans session_completed', async () => {
    const { wrapper, game } = setup()
    await embark(wrapper)
    await game.record('word_said', { themeId: TRAVEL, wordId: 'hello', ok: true })
    await leave(wrapper, 'Abandonner')

    expect(wrapper.get('h1').text()).toBe('Séance interrompue')
    expect(wrapper.get('.sr-only').text()).toBe('3 XP gagnés')
    expect(wrapper.findAll('.lines li').map((li) => li.text())).toContain(
      'Mots nouveaux, en cours+3',
    )
    expect(game.events.map((e) => e.type)).not.toContain('session_completed')
    expect(game.events.filter((e) => e.type === 'word_said')).toHaveLength(1)
  })

  it('quitter pendant la deuxième étape répartit l’XP entre l’étape faite et celle en cours', async () => {
    const { wrapper, game } = setup()
    await embark(wrapper)
    await game.record('word_said', { themeId: TRAVEL, wordId: 'hello', ok: true })
    await finishStep(wrapper, '1 mot dit')
    await game.record('quiz_answered', {
      themeId: TRAVEL,
      quizId: 'listening',
      questionId: 'hello',
      ok: true,
    })
    await leave(wrapper, 'Abandonner')

    const steps = wrapper.get('[aria-labelledby="steps-title"]').findAll('li')
    expect(steps.map((li) => li.text())).toEqual(['1 mot dit+3', 'Quiz d’écoute, en cours+5'])
  })

  it('quitter après une révision sans XP montre quand même le bilan', async () => {
    // Mot déjà dit aujourd'hui : la révision ne rapporte rien de plus
    const { wrapper, game } = setup([said(TODAY, 'hello')])
    await embark(wrapper)
    await game.record('word_reviewed', { themeId: TRAVEL, wordId: 'hello', ok: true })
    await leave(wrapper, 'Abandonner')
    expect(wrapper.get('h1').text()).toBe('Séance interrompue')
    expect(wrapper.get('.sr-only').text()).toBe('0 XP gagnés')
    expect(push).not.toHaveBeenCalled()
  })

  it('quitter avant toute action ramène à l’accueil', async () => {
    const { wrapper } = setup()
    await embark(wrapper)
    await wrapper.get('[aria-label="Quitter la séance"]').trigger('click')
    await flushPromises()
    expect(push).toHaveBeenCalledWith({ name: 'home' })
  })

  describe('pause et reprise', () => {
    const KEY = 'boarding-pass-session-7'

    /** Deux étapes faites, un mot dit. */
    async function twoSteps() {
      const session = setup()
      await embark(session.wrapper)
      await session.game.record('word_said', { themeId: TRAVEL, wordId: 'hello', ok: true })
      await finishStep(session.wrapper, '1 mot dit')
      await finishStep(session.wrapper, 'Quiz')
      return session
    }

    it('mettre en pause ramène à l’accueil, et reprend à l’étape atteinte avec les mêmes points', async () => {
      const { wrapper, game, pinia } = await twoSteps()
      await leave(wrapper, 'Mettre en pause')
      expect(push).toHaveBeenCalledWith({ name: 'home' })
      wrapper.unmount()

      // Pendant la pause, une scène jouée ailleurs : ses 25 XP ne sont pas à la séance
      await game.record('scene_played', { themeId: TRAVEL, dialogueId: 'seoul-check-in' })

      route.query = { reprise: '1' }
      const again = mountScreen(SessionView, pinia)
      await flushPromises()
      expect(stepText(again)).toContain('Étape 3 sur 4')
      await finishStep(again, 'Dialogue')
      await game.record('word_said', { themeId: TRAVEL, wordId: 'passport', ok: true })
      await finishStep(again, 'Fin')

      expect(again.get('h1').text()).toBe('Séance bouclée !')
      expect(again.get('.sr-only').text()).toBe('6 XP gagnés')
      const steps = again.get('[aria-labelledby="steps-title"]').findAll('li')
      expect(steps.map((li) => li.text())).toEqual([
        '1 mot dit+3',
        expect.stringMatching(/^Quiz/),
        expect.stringMatching(/^Dialogue/),
        'Fin+3',
      ])
      expect(game.events.filter((e) => e.type === 'session_completed')).toHaveLength(1)
      expect(localStorage.getItem(KEY)).toBeNull()
    })

    it('reprendre au milieu des mots nouveaux garde les mêmes mots', async () => {
      const { wrapper, game } = setup()
      await embark(wrapper)
      const words = wrapper.findComponent(WordCards).props('words')!
      // Un mot de l'étape est dit : ailleurs, l'activité Mots le mettrait à la fin
      await game.record('word_said', { themeId: TRAVEL, wordId: words[0]!.id, ok: true })
      wrapper.unmount()

      const pinia = getActivePinia()!
      route.query = { reprise: '1' }
      const again = mountScreen(SessionView, pinia)
      await flushPromises()
      expect(again.findComponent(WordCards).props('words')).toEqual(words)
    })

    it('la séance se range sous l’identifiant public du compte', async () => {
      const { wrapper, game } = setup()
      const auth = useAuthStore()
      auth.account = { ...auth.account!, publicId: 'public-7' }
      await embark(wrapper)
      await game.record('word_said', { themeId: TRAVEL, wordId: 'hello', ok: true })
      await flushPromises()
      expect(localStorage.getItem('boarding-pass-session-public-7')).not.toBeNull()
      expect(localStorage.getItem(KEY)).toBeNull()
    })

    it('« Reprendre » est le seul bouton principal du programme', async () => {
      const { wrapper, pinia } = await twoSteps()
      wrapper.unmount()
      const board = mountScreen(SessionView, pinia)
      expect(board.findAll('.board .bp-btn--primary').map((b) => b.text())).toEqual([
        'Reprendre ma séance',
      ])
    })

    it('une nouvelle séance ne remplace celle en pause qu’après confirmation', async () => {
      const first = setup()
      await embark(first.wrapper)
      await first.game.record('word_said', { themeId: TRAVEL, wordId: 'passport', ok: true })
      await finishStep(first.wrapper, 'Mots')
      await leave(first.wrapper, 'Mettre en pause')
      first.wrapper.unmount()
      const kept = () => localStorage.getItem(localStorage.key(0)!)
      const paused = kept()

      const wrapper = mountScreen(SessionView, first.pinia)
      const sheet = () => wrapper.findAll('dialog')[1]!
      const choose = async (choice: string) => {
        await embark(wrapper)
        await flushPromises()
        expect(sheet().attributes('open')).toBeDefined()
        await sheet()
          .findAll('button')
          .find((b) => b.text() === choice)!
          .trigger('click')
        await flushPromises()
        expect(sheet().attributes('open')).toBeUndefined()
      }
      await choose('Annuler')
      expect(wrapper.find('.flight').exists()).toBe(false)
      expect(kept()).toBe(paused)

      await choose('Commencer une nouvelle séance')
      expect(stepText(wrapper)).toContain('Étape 1 sur')
      // Rien de fait : celle en pause attend encore
      expect(kept()).toBe(paused)
      wrapper.unmount()

      const again = mountScreen(SessionView, first.pinia)
      await embark(again)
      await flushPromises()
      await again
        .findAll('dialog button')
        .find((b) => b.text() === 'Reprendre ma séance')!
        .trigger('click')
      await flushPromises()
      expect(stepText(again)).toContain('Étape 2 sur')
    })

    it('sans séance en pause, « Embarquer » part tout de suite', async () => {
      const { wrapper } = setup()
      await embark(wrapper)
      expect(stepText(wrapper)).toContain('Étape 1 sur')
    })

    it('une page fermée sans prévenir garde la séance ; un autre compte ne la voit pas', async () => {
      await twoSteps()
      // Rien n'est démonté : la page est tuée
      const saved = JSON.parse(localStorage.getItem(KEY)!) as { done: string[] }
      expect(saved.done).toEqual(['1 mot dit', 'Quiz'])

      route.query = { reprise: '1' }
      const { pinia } = setupGame({ activeThemes: [TRAVEL] })
      useAuthStore().account = { id: 8, username: 'other', role: 'learner', createdAt: '' }
      const other = mountScreen(SessionView, pinia)
      await flushPromises()
      expect(other.find('.plan').exists()).toBe(true)
      expect(other.get('.board').text()).not.toContain('en pause')
    })

    it('abandonner oublie la séance ; une séance sans action ne se garde pas', async () => {
      const { wrapper } = await twoSteps()
      expect(localStorage.getItem(KEY)).not.toBeNull()
      await leave(wrapper, 'Abandonner')
      wrapper.unmount()
      expect(localStorage.getItem(KEY)).toBeNull()

      const next = setup()
      await embark(next.wrapper)
      next.wrapper.unmount()
      expect(localStorage.getItem(KEY)).toBeNull()
    })

    it('passé minuit, la feuille ne propose plus la pause', async () => {
      const { wrapper, profileStore } = await twoSteps()
      // Il est déjà demain à l'autre bout du monde
      profileStore.profile = { ...profileStore.profile!, timezone: 'Pacific/Kiritimati' }
      await wrapper.get('[aria-label="Quitter la séance"]').trigger('click')
      await flushPromises()
      expect(wrapper.get('dialog').text()).toContain('Abandonner')
      expect(wrapper.get('dialog').text()).not.toContain('Mettre en pause')
    })
  })

  it('« Je ne peux pas parler » : ni micro, ni flux retenu, « Je l’ai dit » d’emblée', async () => {
    const retain = vi.spyOn(recorder, 'retainMic')
    const { wrapper, game } = setup()
    await wrapper.get('[role="switch"]').trigger('click')
    await embark(wrapper)
    const mic = wrapper.findComponent(MicButton)
    expect(mic.find('.mic').exists()).toBe(false)
    await mic.get('.said').trigger('click')
    await flushPromises()
    expect(game.events[game.events.length - 1]).toMatchObject({
      type: 'word_said',
      payload: { ok: true, selfAssessed: true },
    })
    // Le choix suit la séance dans sa pause
    const saved = JSON.parse(localStorage.getItem('boarding-pass-session-7')!) as object
    expect(saved).toMatchObject({ silent: true, done: [] })
    expect(retain).not.toHaveBeenCalled()
  })

  it('« Je ne peux pas parler » choisi au moment de reprendre une séance au micro', async () => {
    const first = setup()
    await embark(first.wrapper)
    await finishStep(first.wrapper, 'Fait')
    first.wrapper.unmount()
    const key = 'boarding-pass-session-7'
    expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ silent: false })

    const { wrapper } = setup()
    await wrapper.get('[role="switch"]').trigger('click')
    route.query = { reprise: '1' }
    await flushPromises()
    wrapper.unmount()
    expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({ silent: true })
  })
})
