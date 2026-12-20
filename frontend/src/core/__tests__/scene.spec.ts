import { describe, expect, it } from 'vitest'

import {
  advance,
  checkDialogue,
  currentChoices,
  currentLine,
  isFinished,
  isLearnerTurn,
  startScene,
  type SceneState,
} from '../scene'
import type { Dialogue } from '@/types/generated/theme'

const linear: Dialogue = {
  id: 'linear',
  title: 'Linéaire',
  setting: 'Réception',
  roles: [
    { id: 'receptionist', name: 'Receptionist' },
    { id: 'you', learner: true },
  ],
  lines: [
    { id: 'l1', role: 'receptionist', en: 'Hello!', fr: 'Bonjour !' },
    { id: 'l2', role: 'you', en: 'Hi!', fr: 'Salut !' },
    { id: 'l3', role: 'receptionist', en: 'Welcome.', fr: 'Bienvenue.' },
  ],
}

// Dialogue à embranchements : l'apprenant choisit une chambre ou un café, puis les deux
// branches se rejoignent en l5 ; un choix permet aussi de revenir en arrière.
const branching: Dialogue = {
  id: 'branching',
  title: 'Embranchements',
  setting: 'Réception',
  roles: [
    { id: 'receptionist', name: 'Receptionist' },
    { id: 'you', learner: true },
  ],
  lines: [
    { id: 'l1', role: 'receptionist', en: 'How can I help you?', fr: 'Je peux vous aider ?' },
    {
      id: 'l2',
      role: 'you',
      en: '',
      fr: '',
      choices: [
        { en: 'I would like a room.', fr: 'Je voudrais une chambre.', next: 'room' },
        { en: 'A coffee, please.', fr: 'Un café, s’il vous plaît.', next: 'coffee' },
      ],
    },
    { id: 'room', role: 'receptionist', en: 'For how many nights?', fr: 'Pour combien de nuits ?' },
    { id: 'room-answer', role: 'you', en: 'Three nights.', fr: 'Trois nuits.', next: 'l5' },
    { id: 'coffee', role: 'receptionist', en: 'Here you are.', fr: 'Voici.' },
    {
      id: 'coffee-answer',
      role: 'you',
      en: '',
      fr: '',
      choices: [
        { en: 'Thank you!', fr: 'Merci !', next: 'l5' },
        { en: 'Actually, a room.', fr: 'En fait, une chambre.', next: 'room' },
      ],
    },
    { id: 'l5', role: 'receptionist', en: 'Have a nice day!', fr: 'Bonne journée !' },
  ],
}

/** Joue un dialogue en donnant les choix dans l'ordre, et rend les lignes parcourues. */
function play(dialogue: Dialogue, choices: number[]): { lines: string[]; state: SceneState } {
  let state = startScene(dialogue)
  const pending = [...choices]
  const lines: string[] = []
  while (!isFinished(state)) {
    lines.push(state.lineId!)
    state =
      currentChoices(dialogue, state).length > 0
        ? advance(dialogue, state, pending.shift())
        : advance(dialogue, state)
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

  it('parcourt chaque branche d’un dialogue à embranchements', () => {
    expect(play(branching, [0]).lines).toEqual(['l1', 'l2', 'room', 'room-answer', 'l5'])
    expect(play(branching, [1, 0]).lines).toEqual(['l1', 'l2', 'coffee', 'coffee-answer', 'l5'])
    expect(play(branching, [1, 1]).lines).toEqual([
      'l1',
      'l2',
      'coffee',
      'coffee-answer',
      'room',
      'room-answer',
      'l5',
    ])
  })

  it('garde les choix faits dans le chemin', () => {
    const { state } = play(branching, [1, 0])
    expect(state.path).toEqual([
      { lineId: 'l1' },
      { lineId: 'l2', choice: 1 },
      { lineId: 'coffee' },
      { lineId: 'coffee-answer', choice: 0 },
      { lineId: 'l5' },
    ])
  })

  it('ne modifie jamais l’état reçu', () => {
    const start = startScene(branching)
    const next = advance(branching, start)
    expect(start).toEqual({ dialogueId: 'branching', lineId: 'l1', path: [] })
    expect(next).not.toBe(start)
  })

  it('exige un choix valide sur une ligne à embranchements', () => {
    const atChoice = advance(branching, startScene(branching))
    expect(currentChoices(branching, atChoice)).toHaveLength(2)
    expect(() => advance(branching, atChoice)).toThrow(/choix/)
    expect(() => advance(branching, atChoice, 2)).toThrow(/choix/)
  })

  it('rôle apprenant par défaut : you', () => {
    const noFlag = {
      ...linear,
      roles: [{ id: 'receptionist', name: 'Receptionist' }, { id: 'you' }] as Dialogue['roles'],
    }
    expect(isLearnerTurn(noFlag, advance(noFlag, startScene(noFlag)))).toBe(true)
  })

  it('valide les dialogues de test', () => {
    expect(checkDialogue(linear)).toEqual([])
    expect(checkDialogue(branching)).toEqual([])
  })

  it('signale les dialogues qui ne se parcourent pas', () => {
    const broken: Dialogue = {
      id: 'broken',
      title: 'Cassé',
      setting: 'Nulle part',
      roles: [
        { id: 'npc', name: 'Npc' },
        { id: 'you', learner: true },
      ],
      lines: [
        {
          id: 'a',
          role: 'npc',
          en: '',
          fr: '',
          choices: [
            { en: '', fr: '', next: 'b' },
            { en: '', fr: '', next: 'b' },
          ],
        },
        { id: 'b', role: 'ghost', en: '', fr: '', next: 'nowhere' },
        { id: 'b', role: 'you', en: '', fr: '' },
      ],
    }
    expect(checkDialogue(broken)).toEqual([
      'ligne b en double',
      "ligne a : choix hors du rôle de l'apprenant",
      'ligne b : rôle inconnu ghost',
      'ligne b : saut vers une ligne inconnue nowhere',
    ])
  })
})
