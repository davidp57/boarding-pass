// Niveaux dans le jeu (BIZ-023) et proposition de monter (BIZ-024), sur un catalogue de test où
// le thème Voyage a un niveau intermédiaire.
import { mount, RouterLinkStub } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import PronText from '@/components/themes/PronText.vue'
import '@/content/__tests__/loaded'
import { getThemeFile } from '@/content/themes'
import { buildSession } from '@/core/session'

import HomeView from '../HomeView.vue'
import ThemeView from '../ThemeView.vue'
import { event, memoryStorage, mountScreen, said, setupGame, TRAVEL } from './gameFixture'
import { SUFFIX } from './leveledCatalog'

vi.mock('virtual:pwa-register', () => ({ registerSW: () => vi.fn() }))
vi.mock('@/content/themes', async () => (await import('./leveledCatalog')).leveledThemes())
vi.mock('@/components/ui/confetti', () => ({ celebrate: vi.fn() }))

const route = {
  params: { themeId: TRAVEL } as Record<string, string>,
  query: {} as Record<string, string>,
}
const replace = vi.fn((to: { query: Record<string, string> }) => {
  route.query = to.query
  return Promise.resolve()
})
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRoute: () => route,
  useRouter: () => ({ replace }),
}))

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  route.query = {}
  replace.mockClear()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

const travel = getThemeFile(TRAVEL, {})!
const beginner = travel.levels.beginner!
const intermediate = travel.levels.intermediate!

function links(wrapper: ReturnType<typeof mountScreen>): string[] {
  return wrapper.findAllComponents(RouterLinkStub).map((l) => String(l.props('to')))
}

function tab(wrapper: ReturnType<typeof mountScreen>, label: string) {
  return wrapper.findAll('.seg button').find((b) => b.text().startsWith(label))!
}

/** Journal où tout le niveau débutant de Voyage est maîtrisé : mots en boîte 3, scènes jouées. */
function masteredBeginner(): object[] {
  const events: object[] = []
  for (const word of beginner.words) {
    events.push(said('2026-12-01', word.id))
    events.push(
      event('2026-12-02', 'word_reviewed', { themeId: TRAVEL, wordId: word.id, ok: true }),
    )
    events.push(
      event('2026-12-05', 'word_reviewed', { themeId: TRAVEL, wordId: word.id, ok: true }),
    )
  }
  for (const dialogue of beginner.dialogues)
    events.push(event('2026-12-05', 'scene_played', { themeId: TRAVEL, dialogueId: dialogue.id }))
  return events
}

describe('page d’un thème, par niveau', () => {
  it('s’ouvre sur le niveau du profil, un niveau pas écrit grisé « Bientôt »', async () => {
    const { pinia, profileStore } = setupGame({ level: 'intermediate' })
    const wrapper = mountScreen(ThemeView, pinia)

    expect(wrapper.get('.flight').text()).toContain('A2')
    expect(tab(wrapper, 'Intermédiaire').attributes('aria-pressed')).toBe('true')
    expect(tab(wrapper, 'Avancé').attributes('disabled')).toBeDefined()
    expect(tab(wrapper, 'Avancé').text()).toContain('Bientôt')
    expect(wrapper.text()).toContain(`${intermediate.words.length} mots à dire`)
    // Au niveau joué, les liens n'ont pas besoin de `?level=`
    expect(links(wrapper)).toContain(`/play/${TRAVEL}/words`)

    // Changer le niveau du profil change le niveau ouvert par défaut
    profileStore.profile = { ...profileStore.profile!, level: 'beginner' }
    await nextTick()
    expect(wrapper.get('.flight').text()).toContain('A1')
    expect(tab(wrapper, 'Débutant').attributes('aria-pressed')).toBe('true')
  })

  it('un onglet passe à un autre niveau, et les liens le gardent jusqu’à l’activité', async () => {
    const { pinia } = setupGame({ level: 'beginner' })
    const wrapper = mountScreen(ThemeView, pinia)

    await tab(wrapper, 'Intermédiaire').trigger('click')
    expect(replace).toHaveBeenCalledWith({ query: { level: 'intermediate' } })
    route.query = { level: 'intermediate' }
    const again = mountScreen(ThemeView, pinia)
    expect(again.get('.flight').text()).toContain('A2')
    const scene = intermediate.dialogues.find((d) => d.kind !== 'quest')!
    expect(links(again)).toContain(`/play/${TRAVEL}/words?level=intermediate`)
    expect(links(again)).toContain(`/play/${TRAVEL}/scene?dialogue=${scene.id}&level=intermediate`)
    expect(links(again)).toContain(`/challenge/${TRAVEL}?level=intermediate`)
  })

  it('ignore un `?level=` qui n’est pas écrit', () => {
    route.query = { level: 'advanced' }
    const { pinia } = setupGame({ level: 'beginner' })
    const wrapper = mountScreen(ThemeView, pinia)
    expect(wrapper.get('.flight').text()).toContain('A1')
  })
})

describe('proposition de monter de niveau', () => {
  it('apparaît sur la page du thème maîtrisé, et un refus ne revient pas', async () => {
    const { pinia, profileStore } = setupGame(
      { level: 'beginner', activeThemes: [TRAVEL] },
      masteredBeginner(),
    )
    const save = vi.spyOn(profileStore, 'save').mockImplementation(async (changes) => {
      profileStore.profile = { ...profileStore.profile!, ...changes }
    })
    const wrapper = mountScreen(ThemeView, pinia)

    expect(wrapper.find('.level-up').exists()).toBe(true)
    expect(wrapper.get('.level-up').text()).toContain('niveau débutant maîtrisé')
    const later = wrapper.findAll('.level-up button').find((b) => b.text() === 'Pas maintenant')!
    await later.trigger('click')
    await nextTick()
    expect(save).toHaveBeenCalledWith({ dismissedLevelUps: [`${TRAVEL}:beginner`] })
    expect(wrapper.find('.level-up').exists()).toBe(false)
  })

  it('ne s’affiche pas tant que le niveau n’est pas maîtrisé', () => {
    const { pinia } = setupGame({ activeThemes: [TRAVEL] }, [
      said('2026-12-01', beginner.words[0].id),
    ])
    const wrapper = mountScreen(ThemeView, pinia)
    expect(wrapper.find('.level-up').exists()).toBe(false)
  })

  it('l’accueil propose de passer le thème, ou tout le profil, au niveau suivant', async () => {
    const { pinia, profileStore } = setupGame(
      { level: 'beginner', activeThemes: [TRAVEL] },
      masteredBeginner(),
    )
    const save = vi.spyOn(profileStore, 'save').mockImplementation(async (changes) => {
      profileStore.profile = { ...profileStore.profile!, ...changes }
    })
    const wrapper = mountScreen(HomeView, pinia)
    const card = wrapper.get('.level-up')
    expect(card.text()).toContain('Passer tout mon profil en intermédiaire')

    await card
      .findAll('button')
      .find((b) => b.text() === 'Passer ce thème en intermédiaire')!
      .trigger('click')
    await nextTick()
    expect(save).toHaveBeenCalledWith({ themeLevels: { [TRAVEL]: 'intermediate' } })
    // Le thème joue maintenant son niveau intermédiaire, pas encore maîtrisé : plus de proposition
    expect(wrapper.find('.level-up').exists()).toBe(false)
    expect(wrapper.text()).toContain('A2')
  })
})

describe('séance, par niveau', () => {
  it('tire ses mots nouveaux du niveau du profil', () => {
    const state = { words: {}, dueReviews: [] }
    const profile = { id: 'p', activeThemes: [TRAVEL] }
    const files = [getThemeFile(TRAVEL, {})!]
    const plan = buildSession(state, files, { ...profile, level: 'intermediate' }, '2026-12-20')
    const words = plan.steps.find((s) => s.kind === 'words')
    expect(plan.level).toBe('intermediate')
    expect(words && 'wordIds' in words && words.wordIds.every((id) => id.endsWith(SUFFIX))).toBe(
      true,
    )
  })
})

describe('prononciation approchée', () => {
  const mountPron = (level: 'beginner' | 'intermediate' | 'advanced') =>
    mount(PronText, { props: { text: 'brèk-feust', level } })

  it('affichée en débutant', () => {
    expect(mountPron('beginner').text()).toBe('brèk-feust')
  })

  it('cachée en intermédiaire, affichée d’un geste', async () => {
    const wrapper = mountPron('intermediate')
    expect(wrapper.text()).toBe('Prononciation')
    await wrapper.get('button').trigger('click')
    expect(wrapper.text()).toBe('brèk-feust')
    // Elle se recache au mot suivant
    await wrapper.setProps({ text: 'tchèk-inn' })
    expect(wrapper.text()).toBe('Prononciation')
  })

  it('absente en avancé', () => {
    expect(mountPron('advanced').text()).toBe('')
  })
})
