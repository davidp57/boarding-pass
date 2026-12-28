// Le contenu bonus des vrais thèmes se joue avec la logique de `core/bonus` : ce que le schéma
// Pydantic ne peut pas vérifier sans la normalisation du comparateur.
import { describe, expect, it } from 'vitest'

import { everyLevel } from '@/content/__tests__/files'
import type { Dialogue } from '@/types/generated/theme'

import {
  advance,
  checkDialogue,
  currentChoices,
  currentLine,
  isFinished,
  startScene,
  type SceneState,
} from '../../scene'
import { pickChoice } from '../choice'
import { expandSlang, matchKeywords } from '../keywords'

describe.each(everyLevel.map((t) => [`${t.id} (${t.level})`, t] as const))(
  'thème %s',
  (_, theme) => {
    const slang = theme.slang ?? []

    it('chaque réponse modèle de chaîne ou de chat passe ses propres mots-clés', () => {
      const replies = [
        ...(theme.chains ?? []).flatMap((c) =>
          c.steps.map((s) => [`${c.id}/${s.id}`, s.reply] as const),
        ),
        ...(theme.chats ?? []).flatMap((c) =>
          c.messages.flatMap((m) => (m.reply ? [[`${c.id}/${m.id}`, m.reply] as const] : [])),
        ),
      ]
      const refused = replies
        .filter(
          ([, reply]) => !matchKeywords(expandSlang(reply.keywords, slang), [reply.sample.en]).ok,
        )
        .map(([id]) => id)
      expect(refused).toEqual([])
    })

    const quests = theme.dialogues.filter((d) => d.kind === 'quest')

    it('chaque réplique d’une roue, dite telle quelle, est choisie sans doute', () => {
      const wrong: string[] = []
      for (const quest of quests) {
        for (const line of quest.lines) {
          line.choices?.forEach((choice, index) => {
            const { pick } = pickChoice(line.choices!, [choice.en])
            if (pick.kind !== 'picked' || pick.index !== index)
              wrong.push(`${quest.id}/${line.id} : ${choice.en}`)
          })
        }
      }
      expect(wrong).toEqual([])
    })

    it('chaque branche d’une quête mène à une fin nommée', () => {
      for (const quest of quests) {
        expect(checkDialogue(quest)).toEqual([])
        const { reached, unnamed } = walkEndings(quest)
        expect(unnamed).toEqual([])
        expect(reached.size).toBeGreaterThan(1)
        expect([...reached].sort()).toEqual(
          quest.lines
            .filter((l) => l.ending)
            .map((l) => l.id)
            .sort(),
        )
      }
    })
  },
)

/**
 * Parcourt toutes les branches d'une quête, chaque ligne une seule fois, et rend les fins
 * atteintes et celles qui n'ont pas de nom.
 */
function walkEndings(quest: Dialogue): { reached: Set<string>; unnamed: string[] } {
  const reached = new Set<string>()
  const unnamed: string[] = []
  const seen = new Set<string>()
  const queue: SceneState[] = [startScene(quest)]
  while (queue.length > 0) {
    const state = queue.pop()!
    const line = currentLine(quest, state)!
    if (seen.has(line.id)) continue
    seen.add(line.id)
    const choices = currentChoices(quest, state)
    const nexts =
      choices.length > 0 ? choices.map((_, i) => advance(quest, state, i)) : [advance(quest, state)]
    for (const next of nexts) {
      if (!isFinished(next)) queue.push(next)
      else if (line.ending) reached.add(line.id)
      else unnamed.push(`${quest.id}/${line.id}`)
    }
  }
  return { reached, unnamed }
}
