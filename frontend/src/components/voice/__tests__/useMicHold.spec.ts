import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'

import { withServerRecognition, type ServerVoice } from '@/activities/__tests__/helpers'
import { openTrackCount } from '@/services/voice/recorder'

import MicButton from '../MicButton.vue'
import { useMicHold } from '../useMicHold'

vi.mock('@/components/ui/sounds', () => ({ useSounds: () => ({ play: vi.fn() }) }))

// Une page qui retient le micro et montre un micro par étape, absent entre deux étapes
// (réplique de l'autre personnage, activité suivante)
const shown = ref(true)
const active = ref(true)
const Page = defineComponent({
  setup() {
    useMicHold(() => active.value)
    return () => (shown.value ? h(MicButton, { expected: 'I have a reservation' }) : h('p'))
  },
})

describe('useMicHold (reconnaissance par le serveur)', () => {
  let server: ServerVoice

  beforeEach(() => {
    server = withServerRecognition()
    shown.value = true
    active.value = true
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  function mountPage() {
    const pinia = createPinia()
    setActivePinia(pinia)
    return mount(Page, { global: { plugins: [pinia] } })
  }

  async function attempt(wrapper: ReturnType<typeof mountPage>) {
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    await wrapper.get('.mic').trigger('click')
    await flushPromises()
    server.respond(['I have a reservation'])
    await flushPromises()
  }

  it('un micro qui disparaît entre deux étapes ne coupe pas le flux', async () => {
    const wrapper = mountPage()
    await attempt(wrapper)
    shown.value = false
    await flushPromises()
    expect(openTrackCount()).toBe(1)
    shown.value = true
    await flushPromises()
    await attempt(wrapper)
    expect(server.getUserMedia).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('la page devenue inactive (bilan) coupe le flux, une fois le micro parti', async () => {
    const wrapper = mountPage()
    await attempt(wrapper)
    shown.value = false
    await flushPromises()
    active.value = false
    await flushPromises()
    expect(openTrackCount()).toBe(0)
    wrapper.unmount()
  })

  it('quitter la page coupe le flux', async () => {
    const wrapper = mountPage()
    await attempt(wrapper)
    wrapper.unmount()
    await flushPromises()
    expect(openTrackCount()).toBe(0)
  })
})
