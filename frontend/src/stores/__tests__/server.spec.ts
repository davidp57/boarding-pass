import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useServerStore } from '../server'

describe('server store', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(() => vi.unstubAllGlobals())

  it('démarre en attente', () => {
    expect(useServerStore().state).toBe('pending')
  })

  it('passe à ko sur une réponse non 2xx', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))
    const store = useServerStore()
    await store.checkHealth()
    expect(store.state).toBe('ko')
  })
})
