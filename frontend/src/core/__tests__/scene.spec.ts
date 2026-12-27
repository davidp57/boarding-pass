import { describe, expect, it } from 'vitest'

import { everyLevel } from '@/content/__tests__/files'
import { themes } from '@/content/themes'
import type { Dialogue } from '@/types/generated/theme'

import {
  advance,
  checkDialogue,
  currentChoices,
  currentLine,
  hasGaps,
  isFinished,
  isLearnerTurn,
  startScene,
  type SceneState,
} from '../scene'

const roles: Dialogue['roles'] = [
  { id: 'receptionist', name: 'Receptionist' },
  { id: 'you', learner: true },
]

const linear: Dialogue = {
  id: 'linear',
  title: 'Linéaire',
  setting: 'Réception',
  roles,
  lines: [
    { id: 'l1', role: 'receptionist', en: 'Hello!', fr: 'Bonjour !' },
    { id: 'l2', role: 'you', en: 'Hi!', fr: 'Salut !' },
    { id: 'l3', role: 'receptionist', en: 'Welcome.', fr: 'Bienvenue.' },
  ],
}

// Dialogue à embranchements : la réceptionniste pose une question, l'apprenant choisit une
// chambre ou un café ; les deux branches se rejoignent en `bye`, et un choix permet de revenir.
const branching: Dialogue = {
  id: 'branching',
  title: 'Embranchements',
  setting: 'Réception',
  roles,
  lines: [
    {
      id: 'ask',
      role: 'receptionist',
      en: 'How can I help you?',
      fr: 'Je peux vous aider ?',
      choices: [
        { en: 'I would like a room.', fr: 'Je voudrais une chambre.', next: 'room' },
        { en: 'A coffee, please.', fr: 'Un café, s’il vous plaît.', next: 'coffee' },
      ],
    },
    { id: 'room', role: 'receptionist', en: 'For how many nights?', fr: 'Pour combien de nuits ?' },
    { id: 'room-answer', role: 'you', en: 'Three nights.', fr: 'Trois nuits.', next: 'bye' },
    {
      id: 'coffee',
      role: 'receptionist',
      en: 'Here you are. Anything else?',
      fr: 'Voici. Autre chose ?',
      choices: [
        { en: 'No, thank you!', fr: 'Non, merci !', next: 'bye' },
        { en: 'A room, actually.', fr: 'Une chambre, en fait.', next: 'room' },
      ],
    },
    { id: 'bye', role: 'receptionist', en: 'Have a nice day!', fr: 'Bonne journée !' },
  ],
}

/** Joue un dialogue en donnant les choix dans l'ordre (0 par défaut), et rend les lignes parcourues. */
function play(dialogue: Dialogue, choices: number[]): { lines: string[]; state: SceneState } {
  let state = startScene(dialogue)
  const pending = [...choices]
  const lines: string[] = []
  // Garde-fou : un dialogue qui boucle ne doit pas bloquer le test.
  while (!isFinished(state) && lines.length < 100) {
    lines.push(state.lineId!)
    const choice = currentChoices(dialogue, state).length > 0 ? (pending.shift() ?? 0) : undefined
    state = advance(dialogue, state, choice)
  }
  return { lines, state }
}

describe('moteur de scène', () => {
  it('parcourt une scène linéaire dans l’ordre', () => {
    let state = startScene(linear)
    expect(currentLine(linear, state)?.id).toBe('l1')
    expect(isLearnerTurn(linear, state)).toBe(false)
    state = advance(linear, state)
    expect(isLearnerTurn(linear, state)).toBe(true)
    state = advance(linear, advance(linear, state))
    expect(isFinished(state)).toBe(true)
    expect(currentLine(linear, state)).toBeNull()
    expect(state.path.map((s) => s.lineId)).toEqual(['l1', 'l2', 'l3'])
    // Avancer une scène finie ne change rien.
    expect(advance(linear, state)).toBe(state)
  })

  it('s’arrête sur une ligne end au milieu de la liste', () => {
    const early: Dialogue = {
      ...linear,
      lines: [
        { id: 'l1', role: 'receptionist', en: 'Hello!', fr: 'Bonjour !' },
        { id: 'l2', role: 'you', en: 'Is it closed?', fr: 'C’est fermé ?', end: true },
        { id: 'l3', role: 'receptionist', en: 'Welcome.', fr: 'Bienvenue.' },
      ],
    }
    const { lines, state } = play(early, [])
    expect(lines).toEqual(['l1', 'l2'])
    expect(state.lineId).toBeNull()
  })

  it('parcourt chaque branche d’un dialogue à embranchements', () => {
    expect(play(branching, [0]).lines).toEqual(['ask', 'room', 'room-answer', 'bye'])
    expect(play(branching, [1, 0]).lines).toEqual(['ask', 'coffee', 'bye'])
    expect(play(branching, [1, 1]).lines).toEqual(['ask', 'coffee', 'room', 'room-answer', 'bye'])
  })

  it('la ligne à choix est dite par son rôle, le choix revient à l’apprenant', () => {
    const atStart = startScene(branching)
    expect(isLearnerTurn(branching, atStart)).toBe(false)
    expect(currentChoices(branching, atStart).map((c) => c.next)).toEqual(['room', 'coffee'])
  })

  it('garde les choix faits dans le chemin', () => {
    const { state } = play(branching, [1, 0])
    expect(state.path).toEqual([
      { lineId: 'ask', choice: 1 },
      { lineId: 'coffee', choice: 0 },
      { lineId: 'bye' },
    ])
  })

  it('ne modifie jamais l’état reçu', () => {
    const start = startScene(branching)
    const next = advance(branching, start, 0)
    expect(start).toEqual({ dialogueId: 'branching', lineId: 'ask', path: [] })
    expect(next).not.toBe(start)
  })

  it('exige un choix valide sur une ligne à embranchements', () => {
    const atChoice = startScene(branching)
    expect(() => advance(branching, atChoice)).toThrow(/choix/)
    expect(() => advance(branching, atChoice, 2)).toThrow(/choix/)
  })

  it('rôle apprenant par défaut : you', () => {
    const noFlag = { ...linear, roles: [roles[0], { id: 'you' }] as Dialogue['roles'] }
    expect(isLearnerTurn(noFlag, advance(noFlag, startScene(noFlag)))).toBe(true)
  })
})

describe('checkDialogue', () => {
  it('valide les dialogues de test', () => {
    expect(checkDialogue(linear)).toEqual([])
    expect(checkDialogue(branching)).toEqual([])
  })

  it('accepte une fin au milieu et une boucle qui a une issue', () => {
    const loop: Dialogue = {
      ...linear,
      lines: [
        {
          id: 'a',
          role: 'receptionist',
          en: 'Again?',
          fr: 'Encore ?',
          choices: [
            { en: 'Yes.', fr: 'Oui.', next: 'a' },
            { en: 'No.', fr: 'Non.', next: 'b' },
          ],
        },
        { id: 'b', role: 'receptionist', en: 'Bye.', fr: 'Au revoir.', end: true },
        { id: 'c', role: 'you', en: 'Hm.', fr: 'Hm.', next: 'a' },
      ],
    }
    // c n'est jamais atteinte ; le reste est valide.
    expect(checkDialogue(loop)).toEqual(['ligne c jamais atteinte'])
  })

  it('signale les enchaînements interdits', () => {
    const broken: Dialogue = {
      ...linear,
      lines: [
        {
          id: 'a',
          role: 'receptionist',
          en: '',
          fr: '',
          end: true,
          choices: [
            { en: '', fr: '', next: 'b' },
            { en: '', fr: '', next: 'nowhere' },
          ],
        },
        { id: 'b', role: 'ghost', en: '', fr: '', next: 'a', end: true },
        { id: 'b', role: 'you', en: '', fr: '' },
      ],
    }
    expect(checkDialogue(broken)).toEqual([
      'ligne b en double',
      'ligne a : choices avec next ou end',
      'ligne a : saut vers une ligne inconnue nowhere',
      'ligne b : rôle inconnu ghost',
      'ligne b : next et end à la fois',
    ])
  })

  it('signale une boucle sans issue', () => {
    const trap: Dialogue = {
      ...linear,
      lines: [
        { id: 'a', role: 'receptionist', en: '', fr: '', next: 'b' },
        { id: 'b', role: 'you', en: '', fr: '', next: 'a' },
        { id: 'c', role: 'receptionist', en: '', fr: '' },
      ],
    }
    expect(checkDialogue(trap)).toEqual([
      'ligne a ne mène à aucune fin',
      'ligne b ne mène à aucune fin',
      'ligne c jamais atteinte',
    ])
  })
})

describe('hasGaps', () => {
  it('repère un trou dans une réplique, et seulement un trou bien formé', () => {
    expect(hasGaps({ lines: [{ en: 'Hello!' }, { en: 'A [table] for two?' }] })).toBe(true)
    expect(hasGaps({ lines: [{ en: 'Hello!' }, { en: 'No [] here.' }] })).toBe(false)
  })
})

describe('thèmes du dépôt', () => {
  const dialogues = everyLevel.flatMap((theme) =>
    theme.dialogues.map((dialogue) => [theme.id, dialogue.id, dialogue] as const),
  )

  it('contient au moins les quatre premiers thèmes', () => {
    expect(themes.map((t) => t.id)).toEqual(
      expect.arrayContaining(['diablo4-coop', 'kdramas', 'sport-solo', 'travel-airport-hotel']),
    )
    expect(dialogues.length).toBeGreaterThanOrEqual(4)
  })

  it.each(dialogues)('%s / %s se parcourt jusqu’à la fin', (_, __, dialogue) => {
    expect(checkDialogue(dialogue)).toEqual([])
    const { lines, state } = play(dialogue, [])
    expect(isFinished(state)).toBe(true)
    expect(lines.length).toBeGreaterThan(0)
  })
})
