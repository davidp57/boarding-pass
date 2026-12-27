import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import '@/content/__tests__/loaded'
import { getTheme } from '@/content/themes'
import { utterance } from '@/core/sentence'
import { FakeRecognition } from '@/services/voice/__tests__/fakes'

import {
  buttons,
  mountActivity,
  recorded,
  withoutRecognition,
  withRecognition,
} from '../../__tests__/helpers'
import CouchMission from '../CouchMission.vue'

vi.mock('@/components/ui/confetti', () => ({ celebrate: vi.fn() }))
vi.mock('@/components/ui/sounds', () => ({
  useSounds: () => ({ play: vi.fn() }),
  playSound: vi.fn(),
}))

const THEME = getTheme('diablo4-coop', {})!

/** Verrou d'écran simulé : compte les demandes et les relâchements. */
function stubWakeLock() {
  const lock = {
    released: 0,
    release: vi.fn(async () => void lock.released++),
    addEventListener: vi.fn(),
  }
  const wakeLock = { request: vi.fn(async () => lock) }
  vi.stubGlobal('navigator', { ...navigator, wakeLock })
  return { wakeLock, lock }
}

afterEach(() => vi.unstubAllGlobals())

async function start() {
  const mounted = mountActivity(CouchMission, { theme: THEME })
  await buttons(mounted.wrapper, 'Réviser la carte')[0]!.trigger('click')
  await flushPromises()
  return mounted
}

describe('CouchMission', () => {
  beforeEach(() => withoutRecognition())

  it('révise la carte, la garde allumée, puis enregistre les phrases cochées', async () => {
    const { wakeLock, lock } = stubWakeLock()
    const { wrapper, record } = await start()
    const card = wrapper.findAll('.phrases li .en').map((e) => e.text())
    expect(card).toHaveLength(5)
    expect(wakeLock.request).toHaveBeenCalledWith('screen')

    for (let n = 0; n < 5; n++) await wrapper.get('.said').trigger('click')
    expect(wrapper.text()).toContain("L'écran reste allumé")
    await buttons(wrapper, "L'activité est finie")[0]!.trigger('click')
    expect(lock.release).toHaveBeenCalled()

    const boxes = wrapper.findAll('input[type="checkbox"]')
    await boxes[3]!.setValue(true)
    await boxes[0]!.setValue(true)
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    const ids = THEME.couchMission!.phrases
    const heard = recorded(record)[0]![1] as { heard: string[] }
    expect(recorded(record)[0]![0]).toBe('couch_completed')
    // Les mots cochés, dans l'ordre de la carte, tous tirés de la mission du thème
    expect(heard.heard).toHaveLength(2)
    expect(heard.heard.every((id) => ids.includes(id))).toBe(true)
    expect(wrapper.emitted('done')?.[0]).toEqual([{ summary: '2 phrases entendues sur 5' }])
  })

  it('reste utilisable sans Wake Lock', async () => {
    vi.stubGlobal('navigator', { ...navigator, wakeLock: undefined })
    const { wrapper } = await start()
    for (let n = 0; n < 5; n++) await wrapper.get('.said').trigger('click')
    expect(wrapper.text()).toContain('Ton téléphone peut se mettre en veille')
  })
})

describe('CouchMission au micro', () => {
  beforeEach(() => withRecognition())

  it('passe à la phrase suivante quand le micro valide', async () => {
    stubWakeLock()
    const { wrapper } = await start()
    const first = wrapper.get('.phrases .now .en').text()
    await wrapper.get('.mic').trigger('click')
    const { text } = utterance(THEME.words.find((w) => w.en === first)!)
    FakeRecognition.last.final(text)
    await flushPromises()
    expect(wrapper.get('.phrases .now .en').text()).not.toBe(first)
    expect(wrapper.findAll('.phrases .done')).toHaveLength(1)
  })
})
