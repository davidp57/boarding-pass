import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import '@/content/__tests__/loaded'
import { getTheme } from '@/content/themes'
import { FakeRecognition } from '@/services/voice/__tests__/fakes'
import type { Dialogue } from '@/types/generated/theme'

import {
  buttons,
  mountActivity,
  recorded,
  THEME as TEST_THEME,
  withoutRecognition,
  withRecognition,
} from '../../__tests__/helpers'
import RpgQuest from '../RpgQuest.vue'

vi.mock('@/components/ui/confetti', () => ({ celebrate: vi.fn() }))
vi.mock('@/components/ui/sounds', () => ({
  useSounds: () => ({ play: vi.fn() }),
  playSound: vi.fn(),
}))

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const tick = () => vi.advanceTimersByTimeAsync(10_000)
const THEME = getTheme('diablo4-coop', {})!
const CELLAR = THEME.dialogues.find((d) => d.id === 'village-cellar')!

async function start(dialogue: Dialogue = CELLAR, theme = THEME) {
  const mounted = mountActivity(RpgQuest, { theme, dialogue })
  await buttons(mounted.wrapper, 'Commencer la quête')[0]!.trigger('click')
  await tick()
  return mounted
}

async function say(
  wrapper: Awaited<ReturnType<typeof start>>['wrapper'],
  ...alternatives: string[]
) {
  await wrapper.get('.mic').trigger('click')
  FakeRecognition.last.final(...alternatives)
  await flushPromises()
  await tick()
}

describe('RpgQuest', () => {
  it('suit la réplique dite au micro jusqu’à une fin nommée', async () => {
    withRecognition()
    const { wrapper, record } = await start()
    expect(wrapper.get('.box').text()).toContain('A monster is in my cellar')
    expect(wrapper.findAll('.wheel li')).toHaveLength(3)
    await say(wrapper, 'what monster')
    expect(wrapper.get('.box').text()).toContain('A big spider!')
    expect(wrapper.get('.echo').text()).toContain('What monster?')
    await say(wrapper, "I don't like spiders")
    await tick()
    expect(recorded(record)).toEqual([
      [
        'quest_completed',
        { themeId: 'diablo4-coop', dialogueId: 'village-cellar', endingId: 'spider-end' },
      ],
    ])
    expect(wrapper.get('.ending').text()).toContain('Nouvelle fin découverte')
    expect(wrapper.get('.ending-name').text()).toBe("La cave reste fermée, et l'araignée avec.")
    await buttons(wrapper, 'Terminer la quête')[0]!.trigger('click')
    expect(wrapper.emitted('done')?.[0]).toEqual([
      { summary: "Nouvelle fin : La cave reste fermée, et l'araignée avec. (1/5 fins)" },
    ])
  })

  it('propose les deux répliques les plus proches en cas de doute', async () => {
    withRecognition()
    const dialogue = {
      id: 'doubt',
      kind: 'quest',
      title: 'Doute',
      setting: 'Test',
      roles: [
        { id: 'npc', name: 'Guard' },
        { id: 'you', learner: true },
      ],
      lines: [
        {
          id: 'ask',
          role: 'npc',
          en: 'What do you do?',
          fr: 'Que fais-tu ?',
          choices: [
            { en: 'I attack the spider', fr: "J'attaque l'araignée", next: 'spider' },
            { en: 'I attack the monster', fr: "J'attaque le monstre", next: 'monster' },
            { en: 'I run away', fr: 'Je fuis', next: 'run' },
          ],
        },
        {
          id: 'spider',
          role: 'npc',
          en: 'Spider down.',
          fr: 'Araignée vaincue.',
          end: true,
          ending: 'Araignée',
        },
        {
          id: 'monster',
          role: 'npc',
          en: 'Monster down.',
          fr: 'Monstre vaincu.',
          end: true,
          ending: 'Monstre',
        },
        { id: 'run', role: 'npc', en: 'Coward!', fr: 'Lâche !', ending: 'Fuite' },
      ],
    } as Dialogue
    const { wrapper, record } = await start(dialogue, TEST_THEME)
    await say(wrapper, 'I attack')
    expect(wrapper.text()).toContain('Tu as dit laquelle ?')
    const offered = wrapper.findAll('button.spoke')
    expect(offered.map((b) => b.find('b').text())).toEqual([
      'I attack the spider',
      'I attack the monster',
    ])
    await offered[1]!.trigger('click')
    await tick()
    await tick()
    expect(recorded(record)[0]![1]).toMatchObject({ endingId: 'monster' })
  })

  it("avec « Je l'ai dit », la roue se touche", async () => {
    withoutRecognition()
    const { wrapper, record } = await start()
    expect(wrapper.findAll('button.spoke')).toHaveLength(0)
    await wrapper.get('.said').trigger('click')
    const spokes = wrapper.findAll('button.spoke')
    expect(spokes).toHaveLength(3)
    await spokes[2]!.trigger('click')
    await tick()
    await tick()
    expect(recorded(record)[0]![1]).toMatchObject({ endingId: 'busy-end' })
    expect(wrapper.get('.ending-name').text()).toBe('Tu passes ton chemin. Le monstre attendra.')
  })
})
