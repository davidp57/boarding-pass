import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getTheme } from '@/content/themes'
import {
  FakeRecognition,
  FakeSynthesis,
  FakeUtterance,
  voice,
} from '@/services/voice/__tests__/fakes'

import { PASS_PAUSE_MS } from '../bonus/constants'
import ShadowingRound from '../bonus/ShadowingRound.vue'
import { buttons, mountActivity, recorded, withoutRecognition, withRecognition } from './helpers'

vi.mock('@/components/ui/confetti', () => ({ celebrate: vi.fn() }))
vi.mock('@/components/ui/sounds', () => ({
  useSounds: () => ({ play: vi.fn() }),
  playSound: vi.fn(),
}))

const theme = getTheme('travel-airport-hotel')!
let synth: FakeSynthesis

beforeEach(() => {
  vi.useFakeTimers()
  synth = new FakeSynthesis()
  synth.voices = [voice('en-US', 'US', true)]
  vi.stubGlobal('speechSynthesis', synth)
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

/** Laisse la synthèse finir sa lecture, puis la pause entre deux passages. */
async function endReading() {
  await flushPromises()
  synth.finish()
  await vi.advanceTimersByTimeAsync(PASS_PAUSE_MS)
  await flushPromises()
}

describe('Shadowing', () => {
  it('lit la phrase lente puis normale sans geste, et ne demande le micro qu’au dernier passage', async () => {
    withRecognition()
    const { wrapper } = mountActivity(ShadowingRound, { theme, count: 1, seed: 's' })
    await flushPromises()
    expect(synth.spoken).toHaveLength(1)
    expect(synth.spoken[0]!.rate).toBeLessThan(1)
    expect(wrapper.find('.mic').exists()).toBe(false)

    await endReading()
    expect(synth.spoken).toHaveLength(2)
    expect(synth.spoken[1]!.rate).toBe(1)
    expect(synth.spoken[1]!.text).toBe(synth.spoken[0]!.text)
    expect(wrapper.find('.mic').exists()).toBe(false)

    await endReading()
    expect(synth.spoken).toHaveLength(2)
    expect(wrapper.find('.mic').exists()).toBe(true)
  })

  it('enregistre la phrase dite seule au micro, puis finit', async () => {
    withRecognition()
    const { wrapper, record } = mountActivity(ShadowingRound, { theme, count: 1, seed: 's' })
    await endReading()
    await endReading()
    const wordId = wrapper.get('[data-word]').attributes('data-word')!
    const en = theme.words.find((w) => w.id === wordId)!.en
    await wrapper.get('.mic').trigger('click')
    FakeRecognition.last.final(en)
    await flushPromises()
    await vi.advanceTimersByTimeAsync(2000)
    expect(recorded(record)).toEqual([
      ['shadowing_completed', { themeId: theme.id, wordId, ok: true }],
    ])
    expect(wrapper.emitted('done')).toHaveLength(1)
  })

  it("sans reconnaissance, « Je l'ai dit » note l'auto-évaluation ; sans synthèse, la phrase reste à l'écran", async () => {
    withoutRecognition()
    vi.stubGlobal('speechSynthesis', undefined)
    const { wrapper, record } = mountActivity(ShadowingRound, { theme, count: 1, seed: 's' })
    await vi.advanceTimersByTimeAsync(PASS_PAUSE_MS * 3)
    await flushPromises()
    const wordId = wrapper.get('[data-word]').attributes('data-word')!
    await buttons(wrapper, "Je l'ai dit")[0]!.trigger('click')
    await flushPromises()
    expect(recorded(record)).toEqual([
      ['shadowing_completed', { themeId: theme.id, wordId, ok: true, selfAssessed: true }],
    ])
  })

  it('passer une phrase la note ratée et enchaîne avec la suivante', async () => {
    withRecognition()
    const { wrapper, record } = mountActivity(ShadowingRound, { theme, count: 2, seed: 's' })
    await endReading()
    await endReading()
    const first = wrapper.get('[data-word]').attributes('data-word')
    await buttons(wrapper, 'Passer cette phrase')[0]!.trigger('click')
    await flushPromises()
    expect(recorded(record)[0]![1]).toMatchObject({ ok: false })
    expect(wrapper.get('[data-word]').attributes('data-word')).not.toBe(first)
    // La phrase suivante repart au passage lent
    expect(wrapper.find('.mic').exists()).toBe(false)
    expect(wrapper.emitted('progress')!.slice(-1)[0]).toEqual([2, 2])
  })
})
