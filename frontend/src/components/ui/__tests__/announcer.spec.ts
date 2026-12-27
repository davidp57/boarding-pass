import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import { announce, ANNOUNCE_CLEAR_MS, ANNOUNCE_DELAY_MS, announcement } from '../announcer'
import LiveAnnouncer from '../LiveAnnouncer.vue'

beforeEach(() => {
  vi.useFakeTimers()
  announcement.value = []
})
afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

const elapse = async () => {
  vi.advanceTimersByTime(ANNOUNCE_DELAY_MS)
  await nextTick()
}

describe('zone annoncée des résultats', () => {
  it('existe, vide, avant la première annonce ; le même texte deux fois passe par une zone vide', async () => {
    mount(LiveAnnouncer, { attachTo: document.body })
    const zone = document.querySelector('[role="status"]')!
    expect(zone.getAttribute('aria-live')).toBe('polite')
    expect(zone.textContent!.trim()).toBe('')

    announce('Parfait !')
    await elapse()
    expect(zone.textContent!.trim()).toBe('Parfait !')
    announce('Parfait !')
    await nextTick()
    expect(zone.textContent!.trim()).toBe('')
    await elapse()
    expect(zone.textContent!.trim()).toBe('Parfait !')
  })

  it('se vide après quelques secondes', async () => {
    announce('Parfait !')
    await elapse()
    vi.advanceTimersByTime(ANNOUNCE_CLEAR_MS)
    expect(announcement.value).toEqual([])
  })

  it("deux annonces rapprochées n'en font qu'une, la dernière", async () => {
    mount(LiveAnnouncer, { attachTo: document.body })
    announce('Presque !')
    announce(['La bonne réponse :', { en: 'the ticket' }])
    await elapse()
    const zone = document.querySelector('[role="status"]')!
    expect(zone.textContent!.trim()).toBe('La bonne réponse : the ticket')
    expect(zone.querySelector('[lang="en"]')!.textContent).toBe('the ticket')
  })
})
