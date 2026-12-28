// Moteur de chaîne question-réponse (BIZ-014) : les questions se suivent dans l'ordre du thème,
// une réponse reconnue par mots-clés débloque la suivante.
// L'état est une valeur immuable : chaque pas rend un nouvel état.

import type { Chain, ChainStep, Slang } from '@/types/generated/theme'

import { expandSlang, matchKeywords, type KeywordResult } from './keywords'

export interface ChainAnswer {
  stepId: string
  /** Phrase reconnue, ou la réponse modèle après « Je l'ai dit ». */
  said: string
  selfAssessed: boolean
  /** Essais sur cette question, réussite comprise. */
  attempts: number
}

export interface ChainState {
  chainId: string
  /** Index de la question en cours ; vaut le nombre de questions une fois la chaîne finie. */
  index: number
  /** Essais ratés sur la question en cours. */
  failures: number
  answers: ChainAnswer[]
}

export function startChain(chain: Chain): ChainState {
  return { chainId: chain.id, index: 0, failures: 0, answers: [] }
}

export function currentStep(chain: Chain, state: ChainState): ChainStep | null {
  return chain.steps[state.index] ?? null
}

export function isChainFinished(chain: Chain, state: ChainState): boolean {
  return state.index >= chain.steps.length
}

function next(state: ChainState, step: ChainStep, said: string, selfAssessed: boolean): ChainState {
  return {
    chainId: state.chainId,
    index: state.index + 1,
    failures: 0,
    answers: [
      ...state.answers,
      { stepId: step.id, said, selfAssessed, attempts: state.failures + 1 },
    ],
  }
}

/**
 * Donne la réponse reconnue à la question en cours. Acceptée, la chaîne passe à la question
 * suivante ; refusée, elle reste sur place et compte un échec. Sur une chaîne finie, rend l'état
 * tel quel avec un résultat refusé.
 */
export function answerStep(
  chain: Chain,
  state: ChainState,
  alternatives: readonly string[],
  slang: readonly Slang[] = [],
  threshold?: number,
): { state: ChainState; result: KeywordResult } {
  const step = currentStep(chain, state)
  if (!step) return { state, result: matchKeywords([], alternatives) }
  const result = matchKeywords(expandSlang(step.reply.keywords, slang), alternatives, threshold)
  if (!result.ok) return { state: { ...state, failures: state.failures + 1 }, result }
  return { state: next(state, step, result.heard, false), result }
}

/** « Je l'ai dit » : l'apprenant a dit la réponse modèle, la chaîne avance. */
export function confirmStep(chain: Chain, state: ChainState): ChainState {
  const step = currentStep(chain, state)
  return step ? next(state, step, step.reply.sample.en, true) : state
}
