// Moteur de parcours d'un dialogue (BIZ-004) : quelle ligne vient ensuite, avec embranchements.
// Règles du schéma (docs/architecture.md, « Enchaînement des répliques ») : une ligne mène à la
// suivante du tableau, la dernière termine ; `next` saute ; `end: true` termine après la ligne ;
// après une ligne à `choices`, l'apprenant choisit une réplique, la dit, et la scène reprend au
// `next` du choix. Les scènes du MVP sont linéaires.
// L'état est une valeur immuable : chaque pas rend un nouvel état.

import type { Choice, Dialogue, Line } from '@/types/generated/theme'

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

function lineById(dialogue: Dialogue, id: string): Line {
  const line = dialogue.lines.find((l) => l.id === id)
  if (!line) throw new Error(`Dialogue ${dialogue.id} : ligne inconnue ${id}`)
  return line
}

/**
 * Le dialogue a-t-il au moins un trou `[mot]` ? Sans trou, il ne se joue qu'en scène : le
 * dialogue à trous n'aurait rien à remplir, et afficherait à plat les branches d'une scène à choix.
 */
export function hasGaps(dialogue: { lines: readonly Pick<Line, 'en'>[] }): boolean {
  return dialogue.lines.some((line) => /\[[^\]]+\]/.test(line.en))
}

export function learnerRole(dialogue: Dialogue): string {
  return dialogue.roles.find((role) => role.learner)?.id ?? LEARNER_ROLE
}

export function startScene(dialogue: Dialogue): SceneState {
  return { dialogueId: dialogue.id, lineId: dialogue.lines[0]?.id ?? null, path: [] }
}

export function currentLine(dialogue: Dialogue, state: SceneState): Line | null {
  return state.lineId === null ? null : lineById(dialogue, state.lineId)
}

export function isFinished(state: SceneState): boolean {
  return state.lineId === null
}

/** La ligne en cours est une réplique de l'apprenant, à dire. */
export function isLearnerTurn(dialogue: Dialogue, state: SceneState): boolean {
  return currentLine(dialogue, state)?.role === learnerRole(dialogue)
}

/**
 * Répliques proposées à l'apprenant après la ligne en cours ; vide si la ligne n'embranche pas.
 * La ligne elle-même est dite par son rôle, puis l'apprenant choisit et dit une de ces répliques.
 */
export function currentChoices(dialogue: Dialogue, state: SceneState): Choice[] {
  return currentLine(dialogue, state)?.choices ?? []
}

/**
 * Passe à la ligne suivante. Sur une ligne à `choices`, `choice` (index de la réplique choisie)
 * est obligatoire. Sur une scène finie, rend l'état tel quel.
 */
export function advance(dialogue: Dialogue, state: SceneState, choice?: number): SceneState {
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
  } else if (line.end) {
    nextId = null
  } else if (line.next !== undefined) {
    nextId = line.next
  } else {
    const index = dialogue.lines.indexOf(line)
    nextId = dialogue.lines[index + 1]?.id ?? null
  }
  if (nextId !== null) lineById(dialogue, nextId)
  return { dialogueId: state.dialogueId, lineId: nextId, path: [...state.path, step] }
}

/** Lignes qui peuvent suivre une ligne ; vide pour une ligne qui termine le dialogue. */
function successors(dialogue: Dialogue, index: number): string[] {
  const line = dialogue.lines[index]!
  if (line.choices) return line.choices.map((c) => c.next)
  if (line.end) return []
  if (line.next !== undefined) return [line.next]
  const following = dialogue.lines[index + 1]
  return following ? [following.id] : []
}

/**
 * Vérifie qu'un dialogue se parcourt, avec les règles d'enchaînement du schéma : ids uniques,
 * rôles connus, `choices` sans `next` ni `end`, `next` et `end` exclusifs, sauts vers des lignes
 * existantes, chaque ligne atteinte depuis la première et menant à une fin (une boucle est permise
 * si elle a une issue). Rend la liste des erreurs, vide si tout va bien.
 */
export function checkDialogue(dialogue: Dialogue): string[] {
  const errors: string[] = []
  const indexById = new Map<string, number>()
  const roles = new Set(dialogue.roles.map((role) => role.id))
  dialogue.lines.forEach((line, index) => {
    if (indexById.has(line.id)) errors.push(`ligne ${line.id} en double`)
    else indexById.set(line.id, index)
  })
  dialogue.lines.forEach((line, index) => {
    if (!roles.has(line.role)) errors.push(`ligne ${line.id} : rôle inconnu ${line.role}`)
    if (line.choices && (line.next !== undefined || line.end)) {
      errors.push(`ligne ${line.id} : choices avec next ou end`)
    }
    if (line.next !== undefined && line.end) errors.push(`ligne ${line.id} : next et end à la fois`)
    for (const target of successors(dialogue, index)) {
      if (!indexById.has(target))
        errors.push(`ligne ${line.id} : saut vers une ligne inconnue ${target}`)
    }
  })
  if (errors.length > 0) return errors

  // Lignes atteintes depuis la première, puis lignes qui mènent à une fin (parcours à rebours).
  const next = dialogue.lines.map((_, index) =>
    successors(dialogue, index).map((id) => indexById.get(id)!),
  )
  const reached = new Set<number>([0])
  const queue = [0]
  while (queue.length > 0) {
    for (const target of next[queue.shift()!]!) {
      if (!reached.has(target)) {
        reached.add(target)
        queue.push(target)
      }
    }
  }
  const endsReached = new Set(
    next.flatMap((targets, index) => (targets.length === 0 ? [index] : [])),
  )
  let grew = true
  while (grew) {
    grew = false
    next.forEach((targets, index) => {
      if (!endsReached.has(index) && targets.some((t) => endsReached.has(t))) {
        endsReached.add(index)
        grew = true
      }
    })
  }
  dialogue.lines.forEach((line, index) => {
    if (!reached.has(index)) errors.push(`ligne ${line.id} jamais atteinte`)
    else if (!endsReached.has(index)) errors.push(`ligne ${line.id} ne mène à aucune fin`)
  })
  return errors
}
