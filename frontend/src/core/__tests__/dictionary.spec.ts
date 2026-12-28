import { describe, expect, it } from 'vitest'

import type { GameEvent } from '../events'
import {
  countDue,
  countSaid,
  DICTIONARY_ID,
  dictionaryDeck,
  dictionaryKey,
  DRAW_REVIEWS,
  DRAW_SIZE,
  drawDictionary,
  dueInJournal,
  HARD_PRONUNCIATION,
  notebookWords,
  searchIndex,
  searchWords,
  selectWords,
  type VocabularyWord,
} from '../dictionary'
import { requiredWord } from '../sentence'
import type { ThemeFile } from '../levels'
import { dialoguesDone, levelMastery } from '../mastery'
import { buildSession } from '../session'
import { computeState, type WordProgress } from '../state'

const TODAY = '2026-12-20'

// Dictionnaire de test, à lui : le vrai fichier peut changer sans toucher à ces tests
function word(id: string, changes: Partial<VocabularyWord> = {}): VocabularyWord {
  return {
    id: `dico-${id}`,
    en: id,
    fr: id,
    phonetic: id,
    example: { en: id, fr: id },
    source: 'ngsl',
    register: 'standard',
    rank: 1,
    rarity: 1,
    pronunciation: { score: 0.2, pitfalls: [] },
    ...changes,
  }
}
const slang = (id: string, register: 'uk' | 'us' | 'informal') =>
  word(id, { register, rank: null, rarity: null })
const many = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, n) => word(`${prefix}${n}`))

function progress(entries: [VocabularyWord, string][]): Record<string, WordProgress> {
  return Object.fromEntries(
    entries.map(([w, due]) => [
      dictionaryKey(w.id),
      { themeId: DICTIONARY_ID, wordId: w.id, box: 2, lastSeen: '2026-12-01', due },
    ]),
  )
}
const ids = (words: readonly { id: string }[]) => words.map((w) => w.id)

describe('selectWords', () => {
  const words = [
    word('a'),
    word('b', { rarity: 5 }),
    word('c', { pronunciation: { score: HARD_PRONUNCIATION, pitfalls: ['th'] } }),
    slang('d', 'uk'),
    slang('e', 'us'),
    slang('f', 'informal'),
  ]

  it('respecte le palier ; un mot familier n’est dans aucun palier', () => {
    expect(ids(selectWords(words, 1, false))).toEqual(['dico-a', 'dico-c'])
    expect(ids(selectWords(words, 5, false))).toEqual(['dico-b'])
    expect(selectWords(words, 3, false)).toEqual([])
  })

  it('« Familier » réunit UK, US et le familier général', () => {
    expect(ids(selectWords(words, 'slang', false))).toEqual(['dico-d', 'dico-e', 'dico-f'])
  })

  it('le filtre garde les mots au seuil et au-dessus', () => {
    expect(ids(selectWords(words, 1, true))).toEqual(['dico-c'])
    expect(selectWords(words, 'slang', true)).toEqual([])
  })
})

describe('drawDictionary', () => {
  it('mêle révisions dues et mots nouveaux, sans doublon', () => {
    const pool = many('w', 40)
    const known = progress(pool.slice(0, 12).map((w) => [w, TODAY]))
    const draw = drawDictionary(pool, known, TODAY, 's')
    expect(draw.words).toHaveLength(DRAW_SIZE)
    expect(new Set(ids(draw.words)).size).toBe(DRAW_SIZE)
    expect(draw.reviewIds.size).toBe(DRAW_REVIEWS)
    const reviews = draw.words.filter((w) => dictionaryKey(w.id) in known)
    expect(new Set(ids(reviews))).toEqual(draw.reviewIds)
    // Mêlés : les révisions ne sont pas toutes au début ni toutes à la fin
    const flags = draw.words.map((w) => draw.reviewIds.has(w.id))
    expect(flags.slice(0, 5)).toContain(false)
    expect(flags.slice(0, 5)).toContain(true)
  })

  it('prend les révisions les plus en retard', () => {
    const pool = many('w', 30)
    const late = pool.slice(20, 25)
    const known = progress([
      ...pool.slice(0, 10).map((w): [VocabularyWord, string] => [w, TODAY]),
      ...late.map((w): [VocabularyWord, string] => [w, '2026-12-05']),
    ])
    expect(drawDictionary(pool, known, TODAY, 's').reviewIds).toEqual(new Set(ids(late)))
  })

  it('complète avec des mots nouveaux quand peu de révisions sont dues', () => {
    const pool = many('w', 30)
    const draw = drawDictionary(pool, progress([[pool[0]!, TODAY]]), TODAY, 's')
    expect(draw.words).toHaveLength(DRAW_SIZE)
    expect([...draw.reviewIds]).toEqual(['dico-w0'])
  })

  it('complète avec des révisions quand il reste peu de mots nouveaux', () => {
    const pool = many('w', 20)
    const known = progress(pool.slice(0, 18).map((w) => [w, TODAY]))
    const draw = drawDictionary(pool, known, TODAY, 's')
    expect(draw.words).toHaveLength(DRAW_SIZE)
    expect(draw.reviewIds.size).toBe(8)
    expect(ids(draw.words)).toEqual(expect.arrayContaining(['dico-w18', 'dico-w19']))
  })

  it('sans mot nouveau ni dû, reprend des mots déjà vus, hors révision', () => {
    const pool = many('w', 15)
    const known = progress(pool.map((w) => [w, '2027-01-15']))
    const draw = drawDictionary(pool, known, TODAY, 's')
    expect(draw.words).toHaveLength(DRAW_SIZE)
    expect(draw.reviewIds.size).toBe(0)
  })

  it('moins de dix mots : tous, une fois chacun ; aucun mot : tirage vide', () => {
    const pool = many('w', 4)
    const draw = drawDictionary(pool, progress([[pool[1]!, TODAY]]), TODAY, 's')
    expect(ids(draw.words).sort()).toEqual(ids(pool))
    expect([...draw.reviewIds]).toEqual(['dico-w1'])
    expect(drawDictionary([], {}, TODAY, 's').words).toEqual([])
  })

  it('même graine, même tirage ; une autre graine change le tirage', () => {
    const pool = many('w', 60)
    const draw = (seed: string) => ids(drawDictionary(pool, {}, TODAY, seed).words)
    expect(draw('a')).toEqual(draw('a'))
    expect(draw('a')).not.toEqual(draw('b'))
  })
})

describe('révisions dues', () => {
  const pool = many('w', 3)
  const known = {
    ...progress([
      [pool[0]!, TODAY],
      [pool[1]!, '2026-12-21'],
    ]),
    'kdramas/drama': {
      themeId: 'kdramas',
      wordId: 'drama',
      box: 1,
      lastSeen: TODAY,
      due: TODAY,
    },
  }

  it('se comptent dans une liste, ou depuis le journal seul', () => {
    expect(countDue(pool, known, TODAY)).toBe(1)
    expect(dueInJournal(known, TODAY)).toBe(1)
  })
})

describe('searchWords', () => {
  const list = [
    word('mistletoe', { fr: 'gui' }),
    word('rose', { fr: 'rose (fleur)' }),
    word('steal', { fr: 'voler (dérober)' }),
    word('fly', { fr: "voler, prendre l'avion" }),
    word('egg', { fr: 'œuf' }),
    word('abroad', { fr: "à l'étranger" }),
    word('exhausted', { fr: '{épuisé|épuisée|à bout de forces}' }),
    word("what's up", { fr: 'quoi de neuf' }),
    word('heads-up', { fr: 'info, alerte' }),
    word('upset', { fr: 'contrarié' }),
    word('up', { fr: 'en haut' }),
    word('east', { fr: 'est (point cardinal)' }),
    word('grandmother', { fr: 'grand-mère' }),
  ]
  const index = searchIndex(list)
  const search = (query: string) => searchWords(index, query)?.map((w) => w.en)

  it('cherche un début de mot anglais, pas un milieu', () => {
    expect(search('mist')).toEqual(['mistletoe'])
    expect(search('toe')).toEqual([])
  })

  it('cherche dans la traduction, sans accents, casse ni ligatures', () => {
    expect(search('ETRANGER')).toEqual(['abroad'])
    expect(search('étranger')).toEqual(['abroad'])
    expect(search('oeuf')).toEqual(['egg'])
    expect(search('Œuf')).toEqual(['egg'])
    // Accents décomposés, comme en donne un copier-coller depuis un Mac
    expect(search('étranger'.normalize('NFD'))).toEqual(['abroad'])
  })

  it('tolère apostrophes courbes ou absentes, et traits d’union', () => {
    for (const query of ["what's", 'what’s', 'whats', 'whats up', 'what s up'])
      expect(search(query)).toEqual(["what's up"])
    for (const query of ['heads-up', 'heads up', 'headsup', 'heads‑up', 'heads-'])
      expect(search(query)).toEqual(['heads-up'])
    for (const query of ['grand-mère', 'grand mere', 'grandmere'])
      expect(search(query)).toEqual(['grandmother'])
    expect(search('l’étranger')).toEqual(['abroad'])
  })

  it('trouve chaque forme accordée d’une traduction', () => {
    expect(search('épuisée')).toEqual(['exhausted'])
    expect(search('forces')).toEqual(['exhausted'])
  })

  it('met le mot exact d’abord, puis le sens exact, puis les débuts', () => {
    expect(search('up')).toEqual(['up', 'upset', "what's up", 'heads-up'])
    // La précision entre parenthèses n'éloigne pas du sens : ordre du dictionnaire
    expect(search('voler')).toEqual(['steal', 'fly'])
    expect(search('est')).toEqual(['east'])
  })

  it('tous les mots cherchés doivent répondre, dans l’ordre qu’on veut', () => {
    expect(search('avion prendre')).toEqual(['fly'])
    expect(search('prendre bateau')).toEqual([])
  })

  it('un article ou un « to » en tête n’empêche pas de trouver', () => {
    for (const query of ['un œuf', "l'œuf", 'des œuf', 'the egg', 'an egg'])
      expect(search(query)).toEqual(['egg'])
    expect(search('to steal')).toEqual(['steal'])
    // Seul, l'article se cherche comme un autre début de mot
    expect(search('l')).toEqual(['fly', 'abroad'])
  })

  it('sans lettre ni chiffre, il n’y a pas de recherche', () => {
    for (const query of ['', '  ', '?', '’']) expect(searchWords(index, query)).toBeNull()
  })
})

describe('carnet et avancement', () => {
  const list = [...many('w', 4), word('x', { rarity: 2 })]

  it('compte les mots dits d’une liste, sans les mots partis du dictionnaire', () => {
    const known = progress([
      [list[0]!, TODAY],
      [list[4]!, '2027-01-15'],
      [word('gone'), TODAY],
    ])
    expect(countSaid(list, known)).toBe(2)
    expect(countSaid(selectWords(list, 1, false), known)).toBe(1)
    expect(countSaid(list, {})).toBe(0)
  })

  it('donne les mots du carnet dans son ordre, et passe ceux qu’il ne connaît pas', () => {
    const notebook = [
      'dictionary/dico-w2',
      'dictionary/dico-gone',
      'theme/dico-w1',
      'dictionary/dico-w0',
    ]
    expect(ids(notebookWords(list, notebook))).toEqual(['dico-w2', 'dico-w0'])
  })
})

describe('dictionaryDeck', () => {
  it('donne à l’activité Mots des cartes complètes', () => {
    const deck = dictionaryDeck([word('hang out', { phonetic: 'Hèng aout' }), word('quid')])
    expect(deck.id).toBe(DICTIONARY_ID)
    expect(deck.words.map((w) => [w.kind, w.pron])).toEqual([
      ['phrase', 'Hèng aout'],
      ['word', 'quid'],
    ])
  })

  it('garde ce qui dit où est le mot dans sa phrase', () => {
    const [card] = dictionaryDeck([word('lip', { form: 'lips', homophones: ['lipps'] })]).words
    expect(requiredWord(card!)).toEqual({ form: 'lips', base: 'lip', homophones: ['lipps'] })
  })
})

describe('le dictionnaire dans l’état du jeu', () => {
  const level = {
    words: ['one', 'two', 'three', 'four'].map((id) => ({ id, en: id, fr: `${id} en français` })),
    dialogues: [],
    missions: [{ id: 'm', label: 'Dis 3 mots', type: 'words_said', target: 3 }],
  }
  const catalog = [{ id: 'theme', levels: { beginner: level } }] as unknown as ThemeFile[]
  const profile = {
    id: '1',
    timezone: 'Europe/Paris',
    genre: 'f' as const,
    level: 'beginner' as const,
    activeThemes: ['theme'],
    rewards: [],
  }
  let n = 0
  const event = (day: string, type: 'word_said' | 'word_reviewed', themeId: string, id: string) => {
    n += 1
    return {
      id: `e${String(n).padStart(4, '0')}`,
      ts: `${day}T12:00:00+01:00`,
      type,
      payload: { themeId, wordId: id, ok: true },
    } as GameEvent
  }
  const words = ['one', 'two', 'three', 'four', 'five']
  const dico = words.flatMap((w) => [
    event('2026-12-10', 'word_said', DICTIONARY_ID, `dico-${w}`),
    event('2026-12-12', 'word_reviewed', DICTIONARY_ID, `dico-${w}`),
    // Même identifiant qu'un mot du thème : le `themeId` suffit à les séparer
    event('2026-12-12', 'word_reviewed', DICTIONARY_ID, w),
  ])
  const themeEvents = [event('2026-12-19', 'word_said', 'theme', 'one')]
  const without = computeState(themeEvents, profile, catalog, TODAY)
  const withDico = computeState([...themeEvents, ...dico], profile, catalog, TODAY)

  it('les mots entrent dans les boîtes, l’XP et les tampons de mots', () => {
    expect(withDico.words['dictionary/dico-one']).toMatchObject({ box: 2, due: '2026-12-13' })
    expect(withDico.xp.total).toBeGreaterThan(without.xp.total)
    expect(withDico.badges.map((b) => b.id)).toContain('words-10')
    expect(dueInJournal(withDico.words, TODAY)).toBe(10)
  })

  it('l’avancement suit le journal', () => {
    const list = words.map((w) => word(w))
    expect(countSaid(list, withDico.words)).toBe(5)
    expect(countSaid(list, without.words)).toBe(0)
  })

  it('ne donne pas « Thème complet » et ne touche pas à la maîtrise d’un niveau', () => {
    expect(withDico.badges.map((b) => b.id)).not.toContain('theme-complete')
    const mastery = (state: typeof withDico, events: GameEvent[]) =>
      levelMastery('theme', level as never, state.words, dialoguesDone(events))
    expect(mastery(withDico, [...themeEvents, ...dico])).toEqual(mastery(without, themeEvents))
  })

  it('ne change pas la séance de 10 minutes', () => {
    expect(withDico.dueReviews).toEqual(without.dueReviews)
    const session = (state: typeof withDico) => buildSession(state, catalog, profile, TODAY)
    expect(session(withDico)).toEqual(session(without))
  })

  it('n’avance pas une mission de thème, mais bien une mission générique', () => {
    const today = words.map((w) => event(TODAY, 'word_said', DICTIONARY_ID, `dico-${w}`))
    // Plusieurs profils : le tirage des missions dépend de l'identifiant
    const missions = Array.from({ length: 20 }, (_, i) =>
      computeState(today, { ...profile, id: String(i) }, catalog, TODAY),
    ).flatMap((state) => state.missions)
    const themed = missions.filter((m) => m.themeId === 'theme')
    const generic = missions.filter((m) => m.id === 'say-5-words')
    expect(themed.length).toBeGreaterThan(0)
    expect(generic.length).toBeGreaterThan(0)
    expect(themed.every((m) => m.progress === 0)).toBe(true)
    expect(generic.every((m) => m.done)).toBe(true)
  })
})
