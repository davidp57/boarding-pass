import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getTheme } from '@/content/themes'
import { drawSprint } from '@/core/bonus'
import { FakeRecognition } from '@/services/voice/__tests__/fakes'
import { event, setupGame, TODAY, TRAVEL } from '@/views/__tests__/gameFixture'

import SpeedPhrase from '../bonus/SpeedPhrase.vue'
import { buttons, withRecognition } from './helpers'

vi.mock('@/components/ui/confetti', () => ({ celebrate: vi.fn() }))
vi.mock('@/components/ui/sounds', () => ({
  useSounds: () => ({ play: vi.fn() }),
  playSound: vi.fn(),
}))

const theme = getTheme(TRAVEL)!
const SEED = 'seed'
const series = drawSprint(theme, SEED).map((id) => theme.words.find((w) => w.id === id)!)

beforeEach(() => withRecognition())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

/** Monte la série ; `records` donne les temps déjà au journal (en ms) pour la première phrase. */
function mountSprint(firstRecord?: number) {
  const events =
    firstRecord === undefined
      ? []
      : [event(TODAY, 'sprint_said', { themeId: TRAVEL, wordId: series[0]!.id, ms: firstRecord })]
  const { pinia, game } = setupGame({}, events)
  // Le chrono lit l'horloge, les pauses des activités les minuteries : tout est simulé
  vi.useFakeTimers()
  vi.setSystemTime(new Date(`${TODAY}T12:00:00+01:00`))
  const record = vi.fn().mockResolvedValue(undefined)
  game.record = record as typeof game.record
  const wrapper = mount(SpeedPhrase, {
    props: { theme, seed: SEED },
    attachTo: document.body,
    global: { plugins: [pinia] },
  })
  return { wrapper, record }
}

type Wrapper = ReturnType<typeof mountSprint>['wrapper']

/** Dit `text` au micro après avoir laissé passer `ms` depuis le « Go ». */
async function say(wrapper: Wrapper, text: string, ms: number) {
  await vi.advanceTimersByTimeAsync(ms)
  await wrapper.get('.mic').trigger('click')
  FakeRecognition.last.final(text)
  await flushPromises()
}

const go = (wrapper: Wrapper) => buttons(wrapper, 'Go !')[0]!.trigger('click')

describe('SpeedPhrase : phrase la plus rapide', () => {
  it("cache la phrase jusqu'au « Go » et lance le chrono", async () => {
    const { wrapper } = mountSprint()
    expect(wrapper.text()).not.toContain(series[0]!.en)
    await go(wrapper)
    expect(wrapper.get('.big').text()).toBe(series[0]!.en)
    await vi.advanceTimersByTimeAsync(1500)
    expect(wrapper.get('.chrono').text()).toBe('1,5 s')
  })

  it('enregistre le temps validé par le micro et annonce un premier temps', async () => {
    const { wrapper, record } = mountSprint()
    await go(wrapper)
    await say(wrapper, series[0]!.en, 2000)
    expect(record).toHaveBeenCalledWith('sprint_said', {
      themeId: TRAVEL,
      wordId: series[0]!.id,
      ms: 2000,
    })
    expect(wrapper.get('.verdict').attributes('data-kind')).toBe('first')
    expect(wrapper.get('.chrono').text()).toBe('2,0 s')
  })

  it('annonce un record battu, et le garde si le temps est moins bon', async () => {
    const better = mountSprint(5000)
    expect(better.wrapper.text()).toContain('5,0 s')
    await go(better.wrapper)
    await say(better.wrapper, series[0]!.en, 2000)
    expect(better.wrapper.get('.verdict').attributes('data-kind')).toBe('record')
    expect(better.wrapper.text()).toContain('Nouveau record')
    better.wrapper.unmount()

    const slower = mountSprint(1000)
    await go(slower.wrapper)
    await say(slower.wrapper, series[0]!.en, 2000)
    expect(slower.wrapper.get('.verdict').attributes('data-kind')).toBe('slower')
  })

  it("un essai raté ne coupe pas le chrono et n'offre pas « Je l'ai dit »", async () => {
    const { wrapper, record } = mountSprint()
    await go(wrapper)
    await say(wrapper, 'banana', 1000)
    await say(wrapper, 'banana', 1000)
    await say(wrapper, 'banana', 1000)
    expect(record).not.toHaveBeenCalled()
    expect(buttons(wrapper, "Je l'ai dit")).toHaveLength(0)
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final(series[0]!.en)
    await flushPromises()
    expect(record).toHaveBeenCalledWith('sprint_said', expect.objectContaining({ ms: 3000 }))
  })

  it('ne compte pas un temps trop long : ni record, ni événement', async () => {
    const { wrapper, record } = mountSprint()
    await go(wrapper)
    await say(wrapper, series[0]!.en, 61_000)
    expect(record).not.toHaveBeenCalled()
    expect(wrapper.get('.verdict').attributes('data-kind')).toBe('invalid')
  })

  it('finit la série de 5 phrases par sprint_completed, une seule fois', async () => {
    const { wrapper, record } = mountSprint()
    for (const [n, word] of series.entries()) {
      await go(wrapper)
      await say(wrapper, word.en, 1500)
      await buttons(wrapper, n === 4 ? 'Terminer' : 'Phrase suivante')[0]!.trigger('click')
      await flushPromises()
    }
    const types = record.mock.calls.map(([type]) => type)
    expect(types).toEqual([...Array(5).fill('sprint_said'), 'sprint_completed'])
    expect(wrapper.emitted('done')![0]).toEqual([
      { summary: expect.stringContaining('5 phrases sur 5') },
    ])
  })

  it("une série où l'on passe tout ne compte pas", async () => {
    const { wrapper, record } = mountSprint()
    for (let n = 0; n < 5; n++) {
      await go(wrapper)
      await buttons(wrapper, 'Passer cette phrase')[0]!.trigger('click')
      await buttons(wrapper, n === 4 ? 'Terminer' : 'Phrase suivante')[0]!.trigger('click')
      await flushPromises()
    }
    expect(record).not.toHaveBeenCalled()
    expect(wrapper.emitted('done')).toHaveLength(1)
  })

  it("un double clic sur « Terminer » ne finit la série qu'une fois", async () => {
    const { wrapper, record } = mountSprint()
    for (let n = 0; n < 4; n++) {
      await go(wrapper)
      await say(wrapper, series[n]!.en, 1500)
      await buttons(wrapper, 'Phrase suivante')[0]!.trigger('click')
    }
    await go(wrapper)
    await say(wrapper, series[4]!.en, 1500)
    const end = buttons(wrapper, 'Terminer')[0]!
    await end.trigger('click')
    await end.trigger('click')
    await flushPromises()
    expect(wrapper.emitted('done')).toHaveLength(1)
    expect(record.mock.calls.filter(([type]) => type === 'sprint_completed')).toHaveLength(1)
  })
})
