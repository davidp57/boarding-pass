import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import '@/content/__tests__/loaded'
import { getTheme } from '@/content/themes'
import { FakeRecognition } from '@/services/voice/__tests__/fakes'
import type { Dialogue } from '@/types/generated/theme'

import PlayScene from '../PlayScene.vue'
import {
  buttons,
  mountActivity,
  recorded,
  THEME,
  withoutRecognition,
  withRecognition,
} from './helpers'

vi.mock('@/components/ui/confetti', () => ({ celebrate: vi.fn() }))
vi.mock('@/components/ui/sounds', () => ({
  useSounds: () => ({ play: vi.fn() }),
  playSound: vi.fn(),
}))

// Sans synthèse vocale (jsdom), la scène laisse le temps de lire chaque réplique : on avance
// l'horloge au lieu d'attendre.
beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const tick = () => vi.advanceTimersByTimeAsync(10_000)

describe('PlayScene', () => {
  it("joue le check-in en entier avec « Je l'ai dit » seul, sans autre geste", async () => {
    withoutRecognition()
    const theme = getTheme('travel-airport-hotel', {})!
    const dialogue = theme.dialogues.find((d) => d.id === 'seoul-check-in')!
    const { wrapper, record } = mountActivity(PlayScene, { theme, dialogue })
    await buttons(wrapper, 'Jouer la scène')[0]!.trigger('click')

    let said = 0
    let otherButtons = 0
    for (let guard = 0; guard < 40 && !wrapper.emitted('done'); guard++) {
      await tick()
      const button = wrapper.find('.said')
      if (button.exists()) {
        // Entre deux répliques, aucun bouton à toucher hors du micro et de son repli
        otherButtons += wrapper.findAll('.choice, .next').length
        await button.trigger('click')
        said += 1
      }
    }
    expect(otherButtons).toBe(0)
    expect(said).toBe(dialogue.lines.filter((l) => l.role === 'you').length)
    expect(recorded(record)).toEqual([
      ['scene_played', { themeId: 'travel-airport-hotel', dialogueId: 'seoul-check-in' }],
    ])
    expect(wrapper.emitted('done')?.[0]).toEqual([{ summary: 'Scène « Check-in à Séoul » jouée' }])
    // Toutes les répliques sont restées à l'écran, sans crochets
    expect(wrapper.findAll('.bubble')).toHaveLength(dialogue.lines.length)
    expect(wrapper.text()).not.toContain('[')
  })

  it('passe à la suite quand le micro valide la réplique', async () => {
    withRecognition()
    const { wrapper } = mountActivity(PlayScene, { theme: THEME, dialogue: THEME.dialogues[0]! })
    await buttons(wrapper, 'Jouer la scène')[0]!.trigger('click')
    await tick()
    expect(wrapper.get('.now').text()).toContain('Can I have the key?')
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final('can I have the key')
    await tick()
    await flushPromises()
    expect(wrapper.text()).toContain('Here is your key.')
    expect(wrapper.emitted('progress')?.slice(-1)[0]).toEqual([2, 2])
  })

  it('suit un embranchement : la réplique choisie, dite, mène à sa suite', async () => {
    withoutRecognition()
    const dialogue = {
      id: 'branch',
      title: 'Embranchement',
      setting: 'Test',
      roles: [
        { id: 'clerk', name: 'Clerk' },
        { id: 'you', learner: true },
      ],
      lines: [
        {
          id: 'ask',
          role: 'clerk',
          en: 'Tea or coffee?',
          fr: 'Thé ou café ?',
          choices: [
            { en: 'Tea, please.', fr: 'Du thé.', next: 'tea' },
            { en: 'Coffee, please.', fr: 'Du café.', next: 'coffee' },
          ],
        },
        { id: 'tea', role: 'clerk', en: 'Here is your tea.', fr: 'Voici votre thé.', end: true },
        { id: 'coffee', role: 'clerk', en: 'Here is your coffee.', fr: 'Voici votre café.' },
      ],
    } as Dialogue
    const { wrapper, record } = mountActivity(PlayScene, { theme: THEME, dialogue })
    await buttons(wrapper, 'Jouer la scène')[0]!.trigger('click')
    await tick()
    const choices = wrapper.findAll('.choice')
    expect(choices.map((c) => c.find('b').text())).toEqual(['Tea, please.', 'Coffee, please.'])
    await choices[1]!.trigger('click')
    expect(wrapper.get('.now').text()).toContain('Coffee, please.')
    await wrapper.get('.said').trigger('click')
    await tick()
    await tick()
    expect(wrapper.text()).toContain('Here is your coffee.')
    expect(wrapper.text()).not.toContain('Here is your tea.')
    expect(recorded(record).map(([type]) => type)).toEqual(['scene_played'])
  })
})
