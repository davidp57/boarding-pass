// Moteur de parcours d'un dialogue (BIZ-004) : quelle ligne vient ensuite, avec embranchements.
// Sans `next` ni `choices`, une ligne mène à la suivante dans `lines` : les scènes du MVP sont
// linéaires. Une ligne de l'apprenant peut proposer des `choices`, qui mènent chacun à une ligne.
// L'état est une valeur immuable : chaque pas rend un nouvel état.

import type { ChoiceLike, DialogueLike, LineLike } from './state/catalog'

/** Rôle de l'apprenant quand aucun rôle n'est marqué `learner`. */
export const LEARNER_ROLE = 'you'

export interface SceneStep {
  lineId: string
  /** Index du choix fait sur cette ligne, si elle en proposait. */
  choice?: number
}

export interface SceneState {
  dialogueId: string
  /** Ligne en cours, `null` une fois la scène finie. */
  lineId: string | null
  /** Lignes déjà passées, dans l'ordre. */
  path: SceneStep[]
}

function lineById(dialogue: DialogueLike, id: string): LineLike {
  const line = dialogue.lines.find((l) => l.id === id)
  if (!line) throw new Error(`Dialogue ${dialogue.id} : ligne inconnue ${id}`)
  return line
}

export function learnerRole(dialogue: DialogueLike): string {
  return dialogue.roles.find((role) => role.learner)?.id ?? LEARNER_ROLE
}

export function startScene(dialogue: DialogueLike): SceneState {
  return { dialogueId: dialogue.id, lineId: dialogue.lines[0]?.id ?? null, path: [] }
}

export function currentLine(dialogue: DialogueLike, state: SceneState): LineLike | null {
  return state.lineId === null ? null : lineById(dialogue, state.lineId)
}

export function isFinished(state: SceneState): boolean {
  return state.lineId === null
}

/** La ligne en cours est une réplique de l'apprenant (à dire, ou à choisir). */
export function isLearnerTurn(dialogue: DialogueLike, state: SceneState): boolean {
  return currentLine(dialogue, state)?.role === learnerRole(dialogue)
}

/** Choix proposés sur la ligne en cours ; vide si la ligne n'embranche pas. */
export function currentChoices(dialogue: DialogueLike, state: SceneState): ChoiceLike[] {
  return currentLine(dialogue, state)?.choices ?? []
}

/**
 * Passe à la ligne suivante. Sur une ligne à `choices`, `choice` (index du choix) est obligatoire.
 * Sur une scène finie, rend l'état tel quel.
 */
export function advance(dialogue: DialogueLike, state: SceneState, choice?: number): SceneState {
  const line = currentLine(dialogue, state)
  if (!line) return state
  const choices = line.choices ?? []
  let nextId: string | null
  const step: SceneStep = { lineId: line.id }
  if (choices.length > 0) {
    const picked = choice === undefined ? undefined : choices[choice]
    if (!picked) throw new Error(`Ligne ${line.id} : choix ${choice} absent`)
    step.choice = choice
    nextId = picked.next
  } else if (line.next !== undefined) {
    nextId = line.next
  } else {
    const index = dialogue.lines.indexOf(line)
    nextId = dialogue.lines[index + 1]?.id ?? null
  }
  if (nextId !== null) lineById(dialogue, nextId)
  return { dialogueId: state.dialogueId, lineId: nextId, path: [...state.path, step] }
}

/**
 * Vérifie qu'un dialogue se parcourt : ids uniques, rôles connus, sauts vers des lignes existantes,
 * choix seulement sur les lignes de l'apprenant. Rend la liste des erreurs, vide si tout va bien.
 */
export function checkDialogue(dialogue: DialogueLike): string[] {
  const errors: string[] = []
  const ids = new Set<string>()
  const roles = new Set(dialogue.roles.map((role) => role.id))
  const learner = learnerRole(dialogue)
  for (const line of dialogue.lines) {
    if (ids.has(line.id)) errors.push(`ligne ${line.id} en double`)
    ids.add(line.id)
  }
  for (const line of dialogue.lines) {
    if (!roles.has(line.role)) errors.push(`ligne ${line.id} : rôle inconnu ${line.role}`)
    const targets = line.next === undefined ? [] : [line.next]
    if (line.choices) {
      if (line.choices.length === 0) errors.push(`ligne ${line.id} : liste de choix vide`)
      if (line.role !== learner) errors.push(`ligne ${line.id} : choix hors du rôle de l'apprenant`)
      if (line.next !== undefined) errors.push(`ligne ${line.id} : choix et next à la fois`)
      targets.push(...line.choices.map((c) => c.next))
    }
    for (const target of targets) {
      if (!ids.has(target)) errors.push(`ligne ${line.id} : saut vers une ligne inconnue ${target}`)
    }
  }
  return errors
}
