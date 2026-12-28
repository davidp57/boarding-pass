import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useGameStore } from '@/stores/game'

import OfflineIndicator from '../OfflineIndicator.vue'

function setOnline(value: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value)
}

function mountIndicator() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const game = useGameStore()
  return { game, wrapper: mount(OfflineIndicator, { global: { plugins: [pinia] } }) }
}

beforeEach(() => setOnline(true))
afterEach(() => vi.restoreAllMocks())

describe('OfflineIndicator', () => {
  it('ne montre rien en ligne, synchro au repos', () => {
    const { wrapper } = mountIndicator()
    expect(wrapper.find('[data-testid="offline-indicator"]').exists()).toBe(false)
  })

  it('annonce « hors ligne, N actions en attente »', async () => {
    setOnline(false)
    const { game, wrapper } = mountIndicator()
    game.pendingCount = 3
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toBe('Hors ligne, 3 actions en attente')
  })

  it('suit les événements online et offline du navigateur', async () => {
    const { wrapper } = mountIndicator()
    setOnline(false)
    window.dispatchEvent(new Event('offline'))
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toBe('Hors ligne')
    setOnline(true)
    window.dispatchEvent(new Event('online'))
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toBe('')
  })

  it('journal plein : dit qui prévenir, sans proposer de réessayer', async () => {
    const { game, wrapper } = mountIndicator()
    game.syncStatus = 'full'
    game.pendingCount = 2
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toBe("Ton journal est plein, préviens la personne qui gère l'app.")
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('propose de réessayer quand la synchro bute', async () => {
    const { game, wrapper } = mountIndicator()
    const sync = vi.spyOn(game, 'sync').mockResolvedValue()
    game.syncStatus = 'error'
    game.pendingCount = 1
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('Synchro en pause, 1 action en attente')
    await wrapper.get('button').trigger('click')
    expect(sync).toHaveBeenCalledOnce()
  })
})
