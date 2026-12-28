import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { withoutRecognition } from '@/activities/__tests__/helpers'
import OfflineDictionary from '@/components/dictionary/OfflineDictionary.vue'
import TabBar from '@/components/shell/TabBar.vue'
import { dictionaryWords, loadDictionary } from '@/content/dictionary'
import { DICTIONARY_ID, type VocabularyWord } from '@/core/dictionary'
import { loadVocabularyAudioIndex } from '@/services/voice/audio'
import { useGameStore } from '@/stores/game'

import { useRoute, useRouter } from 'vue-router'

import DictionaryView from '../DictionaryView.vue'
import ProgressView from '../ProgressView.vue'
import { event, memoryStorage, mountScreen, said, setupGame, TODAY } from './gameFixture'

vi.mock('virtual:pwa-register', () => ({ registerSW: () => vi.fn() }))
vi.mock('@/components/ui/confetti', () => ({ celebrate: vi.fn() }))
vi.mock('@/components/ui/sounds', () => ({
  useSounds: () => ({ play: vi.fn() }),
  playSound: vi.fn(),
}))
// Un routeur réduit au nom de la route : le choix des mots, et l'exercice en plein cadre
vi.mock('vue-router', async (original) => {
  const { reactive } = await import('vue')
  const route = reactive({ name: 'dictionary', hash: '' })
  const go = ({ name }: { name: string }) => void (route.name = name)
  const router = { push: vi.fn(go), replace: vi.fn(go), back: () => go({ name: 'dictionary' }) }
  return {
    ...(await original<typeof import('vue-router')>()),
    useRoute: () => route,
    useRouter: () => router,
  }
})
// Dictionnaire de test : le vrai fichier grandit sans toucher à ces tests
vi.mock('@/content/dictionary', async () => {
  const { shallowRef } = await import('vue')
  return { dictionaryWords: shallowRef(null), loadDictionary: vi.fn() }
})
vi.mock('@/services/voice/audio', async (original) => ({
  ...(await original<typeof import('@/services/voice/audio')>()),
  loadVocabularyAudioIndex: vi.fn().mockResolvedValue(undefined),
}))

function word(id: string, changes: Partial<VocabularyWord> = {}): VocabularyWord {
  return {
    id: `dico-${id}`,
    en: id,
    fr: `${id} en français`,
    phonetic: `pron-${id}`,
    example: { en: `I say ${id}.`, fr: `Je dis ${id}.` },
    source: 'ngsl',
    register: 'standard',
    rank: 1,
    rarity: 1,
    pronunciation: { score: 0.1, pitfalls: [] },
    ...changes,
  }
}
const WORDS = [
  word('house'),
  word('month', { pronunciation: { score: 0.9, pitfalls: ['th'] } }),
  word('quid', { register: 'uk', rank: null, rarity: null }),
  ...Array.from({ length: 12 }, (_, n) => word(`rare${n}`, { rarity: 5 })),
]

// Un écran resté monté suivrait encore la route partagée
enableAutoUnmount(afterEach)

beforeEach(() => {
  withoutRecognition()
  vi.stubGlobal('localStorage', memoryStorage())
  dictionaryWords.value = null
  useRouter().back()
  vi.mocked(loadDictionary)
    .mockReset()
    .mockImplementation(async () => (dictionaryWords.value = WORDS))
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

type Wrapper = ReturnType<typeof mountScreen>
const button = (wrapper: Wrapper, text: string) =>
  wrapper.findAll('button').find((b) => b.text().includes(text))!

async function open(events: object[] = []) {
  const { pinia, game } = setupGame({}, events)
  const record = vi.spyOn(game, 'record').mockResolvedValue()
  const wrapper = mountScreen(DictionaryView, pinia)
  await flushPromises()
  return { wrapper, record }
}

describe('DictionaryView', () => {
  it('montre chaque choix avec ses mots et ses révisions dues', async () => {
    const { wrapper } = await open([said(TODAY, 'dico-house', DICTIONARY_ID)])
    const rows = wrapper.findAll('.choices li').map((li) => li.text().replace(/\s+/g, ' '))
    expect(rows).toHaveLength(6)
    expect(rows[0]).toContain('2 mots')
    expect(rows[0]).toContain('1 dit')
    expect(rows[0]).toContain('1 à revoir')
    expect(rows[4]).toContain('0 dit')
    expect(wrapper.text()).toContain('1 mot dit sur 15')
    expect(rows[4]).toContain('12 mots')
    expect(rows[5]).toContain('Familier')
    expect(rows[5]).toContain('1 mot')
    expect(button(wrapper, 'Tirer').text()).toBe('Tirer 2 mots')
    await button(wrapper, 'Très rares').trigger('click')
    expect(button(wrapper, 'Tirer').text()).toBe('Tirer 10 mots')
  })

  it('le filtre réduit la liste, et un choix vide ne se lance pas', async () => {
    const { wrapper } = await open()
    await wrapper.get('[role="switch"]').trigger('click')
    expect(button(wrapper, 'Tirer').text()).toBe('Tirer 1 mot')
    await button(wrapper, 'Très rares').trigger('click')
    expect(button(wrapper, 'Aucun mot à tirer').attributes('disabled')).toBeDefined()
    expect(wrapper.get('.empty').text()).toContain('Aucun mot ici')
  })

  it('joue un mélange : révision et mot nouveau ont chacun leur événement', async () => {
    const { wrapper, record } = await open([said(TODAY, 'dico-house', DICTIONARY_ID)])
    await button(wrapper, 'Tirer').trigger('click')
    for (const last of [false, true]) {
      const en = wrapper.get('.card-en').text()
      expect(wrapper.get('.kicker').text()).toContain(en === 'house' ? 'Révision' : 'Mot')
      expect(wrapper.text()).toContain(`pron-${en}`)
      await wrapper.get('.said').trigger('click')
      await flushPromises()
      await button(wrapper, last ? 'Terminer' : 'Mot suivant').trigger('click')
    }
    const payload = { themeId: DICTIONARY_ID, ok: true, selfAssessed: true }
    expect(record).toHaveBeenCalledTimes(2)
    expect(record).toHaveBeenCalledWith('word_reviewed', { ...payload, wordId: 'dico-house' })
    expect(record).toHaveBeenCalledWith('word_said', { ...payload, wordId: 'dico-month' })
    expect(wrapper.text()).toContain('2 mots dits')

    await button(wrapper, 'Choisir d’autres mots').trigger('click')
    expect(wrapper.findAll('.choices li')).toHaveLength(6)
  })

  it('l’exercice a son adresse ; le quitter ramène au choix, où le mot dit compte', async () => {
    const { wrapper, record } = await open()
    expect(wrapper.find('[aria-label^="Retour"]').exists()).toBe(false)
    await button(wrapper, 'Tirer').trigger('click')
    expect(useRoute().name).toBe('dictionary-exercise')
    await wrapper.get('.said').trigger('click')
    await flushPromises()
    expect(record).toHaveBeenCalledTimes(1)
    await wrapper.get('[aria-label="Quitter l\'activité"]').trigger('click')
    expect(useRoute().name).toBe('dictionary')
    expect(wrapper.findAll('.choices li')).toHaveLength(6)
  })

  it('le retour du navigateur ramène au choix ; « avancer » ne montre pas un exercice vide', async () => {
    const { wrapper } = await open()
    await button(wrapper, 'Tirer').trigger('click')
    useRouter().back()
    await flushPromises()
    expect(wrapper.findAll('.choices li')).toHaveLength(6)
    void useRouter().push({ name: 'dictionary-exercise' })
    await flushPromises()
    expect(useRoute().name).toBe('dictionary')
    expect(wrapper.findAll('.choices li')).toHaveLength(6)
  })

  it('étiquette un mot familier, et fait dire sa phrase', async () => {
    const { wrapper } = await open()
    await button(wrapper, 'Familier').trigger('click')
    await button(wrapper, 'Tirer').trigger('click')
    expect(wrapper.findAll('.badge').map((b) => b.text())).toEqual(['UK'])
    expect(wrapper.get('.card-fr').text()).toBe('quid en français')
    expect(wrapper.get('.sentence-en').text()).toBe('I say quid.')
  })

  it('la liste des fichiers à télécharger attend l’index audio, même si les mots sont déjà là', async () => {
    let arrive = () => {}
    vi.mocked(loadVocabularyAudioIndex).mockReturnValueOnce(
      new Promise((resolve) => (arrive = resolve)),
    )
    dictionaryWords.value = WORDS
    const { wrapper } = await open()
    expect(wrapper.findAll('.choices li')).toHaveLength(6)
    expect(wrapper.findComponent(OfflineDictionary).exists()).toBe(false)
    arrive()
    await flushPromises()
    expect(wrapper.findComponent(OfflineDictionary).exists()).toBe(true)
  })

  it('un chargement raté se réessaie', async () => {
    vi.mocked(loadDictionary).mockRejectedValueOnce(new Error('hors ligne'))
    const { wrapper } = await open()
    expect(wrapper.get('[role="alert"]').text()).toContain('pas pu se charger')
    await button(wrapper, 'Réessayer').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.choices li')).toHaveLength(6)
  })
})

const starred = (wordId: string) =>
  event(TODAY, 'notebook_added', { themeId: DICTIONARY_ID, wordId })

describe('recherche', () => {
  const list = (wrapper: Wrapper) => wrapper.findAll('.word-list li').map((li) => li.text())
  const search = (wrapper: Wrapper, text: string) =>
    wrapper.get('input[type="search"]').setValue(text)

  it('remplace le choix par les résultats, et le rend une fois effacée', async () => {
    const { wrapper } = await open()
    await search(wrapper, 'QUID')
    expect(list(wrapper)).toHaveLength(1)
    // Un mot familier garde son étiquette dans la liste
    expect(list(wrapper)[0]).toContain('UK')
    expect(wrapper.get('[role="status"]').text()).toBe('1 mot trouvé')
    expect(wrapper.find('.choices').exists()).toBe(false)
    await search(wrapper, 'zzz')
    expect(wrapper.get('[role="status"]').text()).toContain('Aucun mot trouvé')
    await search(wrapper, '')
    expect(wrapper.find('.choices').exists()).toBe(true)
  })

  it('répond à chaque lettre, même quand le clavier compose encore le mot', async () => {
    const { wrapper } = await open()
    const input = wrapper.get<HTMLInputElement>('input[type="search"]')
    await input.trigger('compositionstart')
    input.element.value = 'qui'
    await input.trigger('input')
    expect(list(wrapper)).toHaveLength(1)
  })

  it('ouvre la carte : sa phrase, ses boutons d’écoute, son étiquette, son étoile', async () => {
    const { wrapper, record } = await open()
    await search(wrapper, 'quid')
    await wrapper.get('.word-list button').trigger('click')
    const sheet = wrapper.get('dialog')
    expect(sheet.get('.card-en').text()).toBe('quid')
    expect(sheet.get('.badge').text()).toBe('UK')
    expect(sheet.get('.sentence-en').text()).toBe('I say quid.')
    expect(sheet.text()).toContain('La phrase')
    // Un double appui n'écrit qu'un événement
    const star = sheet.get('[aria-label="Mettre dans le carnet"]')
    void star.trigger('click')
    await star.trigger('click')
    await flushPromises()
    expect(record.mock.calls).toEqual([
      ['notebook_added', { themeId: DICTIONARY_ID, wordId: 'dico-quid' }],
    ])
  })
})

describe('carnet', () => {
  it('vide, il dit comment le remplir, et ne se joue pas', async () => {
    const { wrapper } = await open()
    await button(wrapper, 'Mon carnet (0)').trigger('click')
    expect(wrapper.text()).toContain('Ton carnet est vide')
    expect(button(wrapper, 'Tirer')).toBeUndefined()
  })

  it('liste ses mots, passe un mot parti du dictionnaire, et se joue seul', async () => {
    const { wrapper, record } = await open([
      starred('dico-rare1'),
      starred('dico-gone'),
      starred('dico-quid'),
    ])
    await button(wrapper, 'Mon carnet (2)').trigger('click')
    expect(wrapper.findAll('.word-list strong').map((w) => w.text())).toEqual(['quid', 'rare1'])
    expect(button(wrapper, 'Tirer').text()).toBe('Tirer 2 mots')
    await button(wrapper, 'Tirer').trigger('click')
    expect(['quid', 'rare1']).toContain(wrapper.get('.card-en').text())
    // L'étoile de la carte jouée : pleine, elle retire le mot
    await wrapper.get('[aria-label="Retirer du carnet"]').trigger('click')
    expect(record.mock.calls[0]![0]).toBe('notebook_removed')
  })

  it('vidé pendant l’exercice, il ne se rejoue pas : retour au carnet', async () => {
    const { wrapper } = await open([starred('dico-quid')])
    await button(wrapper, 'Mon carnet (1)').trigger('click')
    await button(wrapper, 'Tirer').trigger('click')
    await wrapper.get('.said').trigger('click')
    await flushPromises()
    await button(wrapper, 'Terminer').trigger('click')
    useGameStore().events = []
    await button(wrapper, 'Rejouer').trigger('click')
    expect(wrapper.text()).toContain('Ton carnet est vide')
  })
})

describe('le dictionnaire sur les autres écrans', () => {
  it('navigation basse : une pastille avec les mots à revoir, sans charger la liste', () => {
    const { pinia, game } = setupGame({}, [
      said(TODAY, 'dico-house', DICTIONARY_ID),
      said(TODAY, 'dico-quid', DICTIONARY_ID),
      said(TODAY, 'hello'),
    ])
    const wrapper = mountScreen(TabBar, pinia)
    const tab = wrapper.findAll('.tab')[2]!
    expect(wrapper.findAll('.tab').map((t) => t.get('.icon + span').text())).toEqual([
      'Accueil',
      'Thèmes',
      'Dico : dictionnaire, 2 mots à revoir',
      'Défi à deux',
      'Progrès',
    ])
    expect(tab.get('.badge').text()).toBe('2')
    expect(tab.get('.badge').attributes('aria-hidden')).toBe('true')
    expect(loadDictionary).not.toHaveBeenCalled()

    game.events = Array.from({ length: 120 }, (_, n) =>
      said(TODAY, `dico-w${n}`, DICTIONARY_ID),
    ) as typeof game.events
    return flushPromises().then(() => {
      expect(tab.get('.badge').text()).toBe('99+')
      expect(tab.get('.sr-only').text()).toBe(': dictionnaire, 120 mots à revoir')
    })
  })

  it('navigation basse : sans mot à revoir, pas de pastille', () => {
    const { pinia } = setupGame({}, [said(TODAY, 'hello')])
    const wrapper = mountScreen(TabBar, pinia)
    expect(wrapper.find('.badge').exists()).toBe(false)
    expect(wrapper.findAll('.tab')[2]!.text()).toBe('Dico : dictionnaire')
  })

  it('progrès : les mots du dictionnaire ont leur filtre, et leur mot anglais', async () => {
    const { pinia } = setupGame({}, [
      said(TODAY, 'dico-house', DICTIONARY_ID),
      said(TODAY, 'dico-gone-word', DICTIONARY_ID),
      said(TODAY, 'hello'),
    ])
    const wrapper = mountScreen(ProgressView, pinia)
    await flushPromises()
    const shown = () => wrapper.findAll('.leitner .words li').map((li) => li.text())
    expect(shown()).toHaveLength(1)
    await button(wrapper, 'Dictionnaire').trigger('click')
    // « gone-word » a quitté la liste : son identifiant le dit encore
    expect(shown().join()).toContain('house')
    expect(shown().join()).toContain('gone word')
    expect(shown()).toHaveLength(2)
  })

  it('progrès : sans mot du dictionnaire, la liste ne se charge pas', () => {
    const { pinia } = setupGame({}, [said(TODAY, 'hello')])
    mountScreen(ProgressView, pinia)
    expect(loadDictionary).not.toHaveBeenCalled()
  })
})
