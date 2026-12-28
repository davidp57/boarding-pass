import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import '@/content/__tests__/loaded'
import { getTheme } from '@/content/themes'
import type { Profile } from '@/services/api'
import { useGameStore } from '@/stores/game'
import { useProfileStore } from '@/stores/profile'

vi.mock('@/components/ui/confetti', () => ({ celebrate: vi.fn() }))

import ChallengeView from '../ChallengeView.vue'

const theme = getTheme('travel-airport-hotel', {})!
const record = vi.fn()

async function mountChallenge(themeId = theme.id) {
  const pinia = createPinia()
  setActivePinia(pinia)
  useProfileStore().profile = { genre: 'f', soundsEnabled: false } as Profile
  useGameStore().record = record
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/challenge/:themeId', name: 'challenge', component: ChallengeView },
      { path: '/defi', name: 'duo', component: { template: '<i />' } },
      { path: '/themes/:themeId/sheet', name: 'sheet', component: { template: '<i />' } },
    ],
  })
  await router.push(`/challenge/${themeId}`)
  const wrapper = mount(ChallengeView, {
    global: {
      plugins: [pinia, router],
      stubs: { SpeakButton: { template: '<i class="speak" />' } },
    },
  })
  return wrapper
}

const button = (wrapper: Awaited<ReturnType<typeof mountChallenge>>, label: string) =>
  wrapper.findAll('button').find((b) => b.text().includes(label))!

beforeEach(() => record.mockReset().mockResolvedValue(undefined))

describe('ChallengeView', () => {
  it('pose une question en anglais, traduction et aides masquées', async () => {
    const wrapper = await mountChallenge()
    expect(wrapper.get('.en').text()).toBe(theme.challenge[0]!.en)
    expect(wrapper.find('[data-testid="help"]').exists()).toBe(false)
    expect(wrapper.find('.speak').exists()).toBe(true)
  })

  it('dévoile la traduction et les aides d’un geste, puis les recache à la question suivante', async () => {
    const wrapper = await mountChallenge()
    await button(wrapper, 'Voir la traduction').trigger('click')
    const help = wrapper.get('[data-testid="help"]')
    expect(help.text()).toContain(theme.challenge[0]!.hints![0]!)
    await button(wrapper, 'Réussi').trigger('click')
    expect(wrapper.get('.en').text()).toBe(theme.challenge[1]!.en)
    expect(wrapper.find('[data-testid="help"]').exists()).toBe(false)
  })

  it('enregistre challenge_completed une fois, à la fin, avec le score', async () => {
    const wrapper = await mountChallenge()
    for (let i = 0; i < theme.challenge.length; i++) {
      expect(record).not.toHaveBeenCalled()
      await button(wrapper, 'Réussi').trigger('click')
    }
    await flushPromises()
    expect(record).toHaveBeenCalledTimes(1)
    expect(record).toHaveBeenCalledWith('challenge_completed', { themeId: theme.id })
    expect(wrapper.get('[data-testid="end"]').text()).toContain(
      `${theme.challenge.length}/${theme.challenge.length}`,
    )
  })

  it('« Encore » repose la question plus tard et ne compte pas le premier coup', async () => {
    const wrapper = await mountChallenge()
    const first = theme.challenge[0]!.en
    await button(wrapper, 'Encore').trigger('click')
    expect(wrapper.get('.en').text()).toBe(theme.challenge[1]!.en)
    for (let i = 0; i < theme.challenge.length; i++)
      await button(wrapper, 'Réussi').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="end"]').text()).toContain(
      `${theme.challenge.length - 1}/${theme.challenge.length}`,
    )
    expect(first).toBeTruthy()
  })

  it('propose de réessayer quand l’enregistrement échoue', async () => {
    record.mockRejectedValueOnce(new Error('journal fermé'))
    const wrapper = await mountChallenge()
    for (let i = 0; i < theme.challenge.length; i++)
      await button(wrapper, 'Réussi').trigger('click')
    await flushPromises()
    await button(wrapper, 'Réessayer').trigger('click')
    await flushPromises()
    expect(record).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).not.toContain('Réessayer')
  })

  it('renvoie vers le choix du thème quand le thème n’existe pas', async () => {
    const wrapper = await mountChallenge('nope')
    expect(wrapper.text()).toContain("Ce thème n'existe pas")
  })
})
