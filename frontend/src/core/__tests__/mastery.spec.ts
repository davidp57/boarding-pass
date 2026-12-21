import { describe, expect, it } from 'vitest'

import type { GameEvent } from '../events'
import type { Leveled } from '../levels'
import {
  dialoguesDone,
  levelMastery,
  levelUpKey,
  levelUpOffer,
  MASTERY_MIN_BOX,
  type MasteryLevel,
} from '../mastery'
import type { WordProgress } from '../state'

const T = 'kdramas'
const tenWords = Array.from({ length: 10 }, (_, i) => ({ id: `w${i}` }))
const beginner: MasteryLevel = {
  words: tenWords,
  dialogues: [{ id: 'cafe' }, { id: 'quest', kind: 'quest' }],
}
const theme: Leveled<MasteryLevel> = {
  id: T,
  levels: { beginner, intermediate: { words: [{ id: 'i1' }], dialogues: [] } },
}

function progress(boxes: Record<string, number | 'acquired'>): Record<string, WordProgress> {
  return Object.fromEntries(
    Object.entries(boxes).map(([wordId, box]) => [
      `${T}/${wordId}`,
      { themeId: T, wordId, box, lastSeen: '2026-12-01', due: '2026-12-02' },
    ]),
  )
}

/** Les `n` premiers mots en boîte `box`. */
const firstWords = (n: number, box: number | 'acquired') =>
  progress(Object.fromEntries(tenWords.slice(0, n).map((w) => [w.id, box])))
const cafeDone = new Set([`${T}/cafe`])

describe('maîtrise d’un niveau', () => {
  it('demande 80 % des mots en boîte 3 ou plus, acquis compris', () => {
    expect(levelMastery(T, beginner, firstWords(8, MASTERY_MIN_BOX), cafeDone).mastered).toBe(true)
    expect(levelMastery(T, beginner, firstWords(8, 'acquired'), cafeDone).mastered).toBe(true)
    expect(levelMastery(T, beginner, firstWords(7, 5), cafeDone).mastered).toBe(false)
    expect(levelMastery(T, beginner, firstWords(10, 2), cafeDone).mastered).toBe(false)
  })

  it('demande chaque scène réussie, pas les quêtes', () => {
    const result = levelMastery(T, beginner, firstWords(10, 4), new Set())
    expect(result).toEqual({
      wordsMastered: 10,
      wordsTotal: 10,
      scenesDone: 0,
      scenesTotal: 1,
      mastered: false,
    })
  })

  it('compte une scène réussie en trous ou jouée', () => {
    const ev = (type: 'dialogue_completed' | 'scene_played', dialogueId: string): GameEvent =>
      ({
        id: `${type}-${dialogueId}`,
        ts: '2026-12-01T10:00:00Z',
        type,
        payload: { themeId: T, dialogueId },
      }) as GameEvent
    expect([
      ...dialoguesDone([ev('dialogue_completed', 'cafe'), ev('scene_played', 'bus')]),
    ]).toEqual([`${T}/cafe`, `${T}/bus`])
  })
})

describe('proposition de monter', () => {
  const mastered = firstWords(9, 3)

  it('propose le niveau suivant quand le niveau joué est maîtrisé', () => {
    expect(levelUpOffer(theme, { level: 'beginner' }, mastered, cafeDone)).toEqual({
      themeId: T,
      from: 'beginner',
      to: 'intermediate',
      profileToo: true,
    })
  })

  it('ne propose rien avant la maîtrise', () => {
    expect(levelUpOffer(theme, { level: 'beginner' }, firstWords(5, 3), cafeDone)).toBeNull()
  })

  it('ne repropose pas après un refus, sauf au niveau suivant', () => {
    const dismissed = { level: 'beginner' as const, dismissedLevelUps: [levelUpKey(T, 'beginner')] }
    expect(levelUpOffer(theme, dismissed, mastered, cafeDone)).toBeNull()
    // Au niveau intermédiaire, la clé du refus ne vaut plus ; l'avancé n'est pas écrit ici
    const withAdvanced: Leveled<MasteryLevel> = {
      id: T,
      levels: { ...theme.levels, advanced: { words: [{ id: 'a1' }], dialogues: [] } },
    }
    const intermediateDone = progress({ i1: 3 })
    expect(
      levelUpOffer(
        withAdvanced,
        { ...dismissed, themeLevels: { [T]: 'intermediate' } },
        intermediateDone,
        cafeDone,
      ),
    ).toMatchObject({ from: 'intermediate', to: 'advanced' })
  })

  it('ne propose pas un niveau qui n’est pas encore écrit', () => {
    const only: Leveled<MasteryLevel> = { id: T, levels: { beginner } }
    expect(levelUpOffer(only, { level: 'beginner' }, mastered, cafeDone)).toBeNull()
  })

  it('ne propose de monter le profil que s’il est au niveau maîtrisé', () => {
    expect(levelUpOffer(theme, { level: 'beginner' }, mastered, cafeDone)?.profileToo).toBe(true)
    // Thème monté seul en intermédiaire, profil resté débutant : on ne propose que le thème
    const withAdvanced: Leveled<MasteryLevel> = {
      id: T,
      levels: { ...theme.levels, advanced: { words: [{ id: 'a1' }], dialogues: [] } },
    }
    const offer = levelUpOffer(
      withAdvanced,
      { level: 'beginner', themeLevels: { [T]: 'intermediate' } },
      progress({ i1: 3 }),
      cafeDone,
    )
    expect(offer).toMatchObject({ from: 'intermediate', to: 'advanced', profileToo: false })
  })
})
