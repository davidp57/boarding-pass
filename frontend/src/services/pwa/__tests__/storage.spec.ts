import { afterEach, describe, expect, it, vi } from 'vitest'

import { formatBytes, isStorageDurable, requestDurableStorage, storageUsage } from '../storage'

afterEach(() => vi.unstubAllGlobals())

describe('stockage durable', () => {
  it('le demande une fois, pas quand il est déjà acquis', async () => {
    let durable = false
    const persist = vi.fn(async () => (durable = true))
    vi.stubGlobal('navigator', { storage: { persisted: async () => durable, persist } })
    expect(await requestDurableStorage()).toBe(true)
    expect(await requestDurableStorage()).toBe(true)
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['sans l’API', {}],
    ['avec une API vide', { storage: {} }],
    [
      'quand tout échoue',
      {
        storage: Object.fromEntries(
          ['persisted', 'persist', 'estimate'].map((name) => [
            name,
            () => Promise.reject(new Error('non')),
          ]),
        ),
      },
    ],
  ])('%s, ne lève aucune erreur', async (_name, navigator) => {
    vi.stubGlobal('navigator', navigator)
    expect(await isStorageDurable()).toBe(false)
    expect(await requestDurableStorage()).toBe(false)
    expect(await storageUsage()).toBeNull()
  })

  it('écrit une taille lisible', () => {
    expect([300, 640_400, 1_234_567].map(formatBytes)).toEqual([
      '1\u00a0Ko',
      '640\u00a0Ko',
      '1,2\u00a0Mo',
    ])
  })
})
