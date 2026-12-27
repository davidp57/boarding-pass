import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { ANNOUNCE_DELAY_MS, announcement } from '../announcer'
import LoadState from '../LoadState.vue'

beforeEach(() => {
  vi.useFakeTimers()
  announcement.value = []
})
afterEach(() => vi.useRealTimers())

const show = (failed: boolean, retry = async () => {}) =>
  mount(LoadState, { props: { failed, retry } })

it('annonce une attente qui dure, pas un contenu déjà en cache', async () => {
  const quick = show(false)
  vi.advanceTimersByTime(100)
  quick.unmount()
  vi.advanceTimersByTime(1_000)
  expect(announcement.value).toEqual([])

  show(false)
  vi.advanceTimersByTime(300 + ANNOUNCE_DELAY_MS)
  expect(announcement.value).toEqual(['Chargement…'])
})

it('dit le premier échec par une alerte, et annonce les suivants', async () => {
  const wrapper = show(true, async () => {
    await wrapper.setProps({ failed: false })
    await wrapper.setProps({ failed: true })
  })
  vi.advanceTimersByTime(1_000)
  expect(wrapper.get('[role="alert"]').text()).toContain('n’a pas pu se charger')
  expect(announcement.value).toEqual([])

  await wrapper.get('button').trigger('click')
  await flushPromises()
  vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
  expect(announcement.value).toEqual([expect.stringContaining('n’a pas pu se charger')])
})

it('un nouvel essai réussi n’annonce aucun échec', async () => {
  const wrapper = show(true, async () => wrapper.unmount())
  await wrapper.get('button').trigger('click')
  await flushPromises()
  vi.advanceTimersByTime(1_000)
  expect(announcement.value).toEqual([])
})
