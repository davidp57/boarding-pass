import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import { addToastLayer, removeToastLayer } from '@/components/ui/toasts'
import {
  applyUpdate,
  updateAvailable,
  updatePostponed,
  updateStalled,
  updating,
} from '@/services/pwa/register'

import UpdateSheet from '../UpdateSheet.vue'

vi.mock('@/services/pwa/register', async () => {
  const { ref } = await import('vue')
  return {
    updateAvailable: ref(false),
    updatePostponed: ref(false),
    updateStalled: ref(false),
    updating: ref(false),
    applyUpdate: vi.fn(),
  }
})

beforeEach(() => {
  for (const flag of [updateAvailable, updatePostponed, updateStalled, updating]) flag.value = false
  vi.mocked(applyUpdate).mockClear()
})
let wrapper: ReturnType<typeof mountSheet>
const mountSheet = () => mount(UpdateSheet, { attachTo: document.body })
afterEach(() => wrapper.unmount())

const isOpen = () => wrapper.get('dialog').attributes('open') !== undefined
const button = (text: string) => wrapper.findAll('button').find((b) => b.text() === text)!
/** Le temps que la feuille suive l'état. */
const settle = async () => {
  await nextTick()
  await nextTick()
}

it('s’ouvre quand une version attend, et « Mettre à jour » l’installe', async () => {
  wrapper = mountSheet()
  await settle()
  expect(isOpen()).toBe(false)
  updateAvailable.value = true
  await settle()
  expect(isOpen()).toBe(true)
  expect(wrapper.text()).toContain('Une nouvelle version est prête')
  await button('Mettre à jour').trigger('click')
  expect(applyUpdate).toHaveBeenCalledTimes(1)
})

it.each([
  ['Plus tard', () => button('Plus tard').trigger('click')],
  // Échap ferme la boîte sans passer par un bouton
  ['Échap', () => wrapper.get('dialog').trigger('close')],
  [
    'le voile',
    async () => {
      await wrapper.get('dialog').trigger('pointerdown')
      await wrapper.get('dialog').trigger('click')
    },
  ],
])('%s la ferme, même après un passage sur un autre écran', async (_name, dismiss) => {
  updateAvailable.value = true
  wrapper = mountSheet()
  await settle()
  await dismiss()
  await settle()
  expect(isOpen()).toBe(false)
  wrapper.unmount()
  wrapper = mountSheet()
  await settle()
  expect(isOpen()).toBe(false)
})

it('quitter l’accueil sans répondre ne vaut pas « Plus tard »', async () => {
  updateAvailable.value = true
  wrapper = mountSheet()
  await settle()
  wrapper.unmount()
  wrapper = mountSheet()
  await settle()
  expect(isOpen()).toBe(true)
})

it('attend la fermeture d’une autre feuille', async () => {
  const other = document.createElement('dialog')
  addToastLayer(other)
  updateAvailable.value = true
  wrapper = mountSheet()
  await settle()
  expect(isOpen()).toBe(false)
  removeToastLayer(other)
  await settle()
  expect(isOpen()).toBe(true)
})

it('montre l’installation en cours, puis son échec', async () => {
  updateAvailable.value = true
  wrapper = mountSheet()
  updating.value = true
  await settle()
  expect(button('Mise à jour en cours…').attributes('aria-busy')).toBe('true')
  expect(button('Plus tard').attributes('disabled')).toBeDefined()
  updating.value = false
  updateStalled.value = true
  await settle()
  expect(wrapper.get('[role="alert"]').text()).toContain('Ferme l’app, puis rouvre-la')
  expect(button('Mettre à jour').attributes('disabled')).toBeUndefined()
  await button('Plus tard').trigger('click')
  await settle()
  expect(isOpen()).toBe(false)
})
