import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import '@/content/__tests__/loaded'
import { getTheme } from '@/content/themes'
import { FakeRecognition } from '@/services/voice/__tests__/fakes'

import { AFTER_SUCCESS_MS } from '../constants'
import QuestionChain from '../bonus/QuestionChain.vue'
import { buttons, mountActivity, recorded, withoutRecognition, withRecognition } from './helpers'

vi.mock('@/components/ui/confetti', () => ({ celebrate: vi.fn() }))
vi.mock('@/components/ui/sounds', () => ({
  useSounds: () => ({ play: vi.fn() }),
  playSound: vi.fn(),
}))

const theme = getTheme('travel-airport-hotel', {})!
const chain = theme.chains![0]!

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

const mount = () => mountActivity(QuestionChain, { theme, chain })
const current = (wrapper: ReturnType<typeof mount>['wrapper']) =>
  wrapper.get('.now').attributes('data-step')

async function reply(wrapper: ReturnType<typeof mount>['wrapper'], ...alternatives: string[]) {
  await wrapper.get('.mic').trigger('click')
  FakeRecognition.last.final(...alternatives)
  await flushPromises()
  await vi.advanceTimersByTimeAsync(AFTER_SUCCESS_MS + 100)
}

describe('QuestionChain : chaîne question-réponse', () => {
  beforeEach(withRecognition)

  it('pose la première question et accepte une réponse libre qui contient les mots-clés', async () => {
    const { wrapper } = mount()
    expect(current(wrapper)).toBe(chain.steps[0]!.id)
    // Pas la phrase exacte : seulement « yes » dans une réponse plus longue
    await reply(wrapper, 'well yes this is my very first trip')
    expect(current(wrapper)).toBe(chain.steps[1]!.id)
    expect(wrapper.text()).toContain('well yes this is my very first trip')
  })

  it('reste sur la question après un échec et montre la réponse modèle en aide', async () => {
    const { wrapper } = mount()
    expect(wrapper.text()).not.toContain(chain.steps[0]!.reply.sample.en)
    await reply(wrapper, 'banana')
    expect(current(wrapper)).toBe(chain.steps[0]!.id)
    expect(wrapper.text()).toContain(chain.steps[0]!.reply.sample.en)
  })

  it('« Je donne ma langue au chat » montre la réponse modèle, pour cette question seulement', async () => {
    const { wrapper, record } = mount()
    await buttons(wrapper, 'Je donne ma langue au chat')[0]!.trigger('click')
    expect(wrapper.text()).toContain(chain.steps[0]!.reply.sample.en)
    expect(buttons(wrapper, 'Je donne ma langue au chat')).toHaveLength(0)
    await reply(wrapper, chain.steps[0]!.reply.sample.en)
    expect(buttons(wrapper, 'Je donne ma langue au chat')).toHaveLength(1)
    for (const step of chain.steps.slice(1)) await reply(wrapper, step.reply.sample.en)
    expect(recorded(record)).toEqual([
      ['chain_completed', { themeId: theme.id, chainId: chain.id }],
    ])
  })

  it('finit par chain_completed, sans selfAssessed quand tout passe au micro', async () => {
    const { wrapper, record } = mount()
    for (const step of chain.steps) await reply(wrapper, step.reply.sample.en)
    expect(recorded(record)).toEqual([
      ['chain_completed', { themeId: theme.id, chainId: chain.id }],
    ])
    expect(wrapper.emitted('done')).toHaveLength(1)
  })

  it("« Je l'ai dit » (après deux échecs) fait avancer et marque selfAssessed", async () => {
    const { wrapper, record } = mount()
    await reply(wrapper, 'banana')
    await reply(wrapper, 'banana')
    await buttons(wrapper, "Je l'ai dit")[0]!.trigger('click')
    await vi.advanceTimersByTimeAsync(AFTER_SUCCESS_MS + 100)
    expect(current(wrapper)).toBe(chain.steps[1]!.id)
    for (const step of chain.steps.slice(1)) await reply(wrapper, step.reply.sample.en)
    expect(recorded(record)).toEqual([
      ['chain_completed', { themeId: theme.id, chainId: chain.id, selfAssessed: true }],
    ])
  })

  it("sans reconnaissance vocale, toute la chaîne se joue avec « Je l'ai dit »", async () => {
    withoutRecognition()
    const { wrapper, record } = mount()
    for (let n = 0; n < chain.steps.length; n++) {
      await buttons(wrapper, "Je l'ai dit")[0]!.trigger('click')
      await vi.advanceTimersByTimeAsync(AFTER_SUCCESS_MS + 100)
    }
    expect(recorded(record)).toEqual([
      ['chain_completed', { themeId: theme.id, chainId: chain.id, selfAssessed: true }],
    ])
  })
})
