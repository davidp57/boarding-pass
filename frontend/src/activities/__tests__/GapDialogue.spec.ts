import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import GapDialogue from '../GapDialogue.vue'
import { buttons, mountActivity, recorded, THEME, withoutRecognition } from './helpers'

vi.mock('@/components/ui/confetti', () => ({ celebrate: vi.fn() }))
vi.mock('@/components/ui/sounds', () => ({
  useSounds: () => ({ play: vi.fn() }),
  playSound: vi.fn(),
}))

beforeEach(withoutRecognition)
afterEach(() => vi.unstubAllGlobals())

const dialogue = THEME.dialogues[0]!

function mountGaps() {
  return mountActivity(GapDialogue, { theme: THEME, dialogue, seed: 'g' })
}

/** Banque : `texte → exemplaires restants`. */
function bank(wrapper: VueWrapper): Record<string, number> {
  return Object.fromEntries(
    wrapper.findAll('.token').map((t) => {
      const count = t.find('.count')
      return [
        t
          .text()
          .replace(count.exists() ? count.text() : '', '')
          .trim(),
        count.exists() ? Number(count.text().slice(1)) : 1,
      ]
    }),
  )
}

async function tap(wrapper: VueWrapper, text: string): Promise<void> {
  const token = wrapper.findAll('.token').find((t) => t.text().startsWith(text))!
  await token.trigger('click')
}

describe('GapDialogue', () => {
  it('tire la banque des trous, chaque mot une fois avec son compte', () => {
    const { wrapper } = mountGaps()
    expect(bank(wrapper)).toEqual({ Hello: 1, room: 1, key: 2, ready: 1 })
    expect(wrapper.findAll('.gap')).toHaveLength(5)
  })

  it('remplir puis vider un trou rend le mot à la banque', async () => {
    const { wrapper } = mountGaps()
    await tap(wrapper, 'Hello')
    expect(wrapper.get('[data-gap="l1:0"]').text()).toBe('Hello')
    expect(bank(wrapper).Hello).toBeUndefined()
    await tap(wrapper, 'key')
    expect(wrapper.get('[data-gap="l1:1"]').text()).toBe('key')
    expect(bank(wrapper).key).toBe(1)

    await wrapper.get('[data-gap="l1:0"]').trigger('click')
    expect(wrapper.get('[data-gap="l1:0"]').text()).toBe('')
    expect(bank(wrapper).Hello).toBe(1)
    // Le prochain mot va dans le premier trou libre
    await tap(wrapper, 'room')
    expect(wrapper.get('[data-gap="l1:0"]').text()).toBe('room')
  })

  it('colore les trous faux sans rien enregistrer, puis enregistre le dialogue juste', async () => {
    const { wrapper, record } = mountGaps()
    for (const text of ['room', 'Hello', 'key', 'key', 'ready']) await tap(wrapper, text)
    await buttons(wrapper, 'Vérifier')[0]!.trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-gap="l1:0"]').attributes('data-state')).toBe('bad')
    expect(wrapper.get('[data-gap="l1:1"]').attributes('data-state')).toBe('bad')
    expect(wrapper.get('[data-gap="l2:0"]').attributes('data-state')).toBe('ok')
    expect(record).not.toHaveBeenCalled()

    // Un trou juste ne se vide pas ; les faux, si
    await wrapper.get('[data-gap="l2:0"]').trigger('click')
    expect(wrapper.get('[data-gap="l2:0"]').text()).toBe('key')
    await wrapper.get('[data-gap="l1:0"]').trigger('click')
    await wrapper.get('[data-gap="l1:1"]').trigger('click')
    await tap(wrapper, 'Hello')
    await tap(wrapper, 'room')
    await buttons(wrapper, 'Vérifier')[0]!.trigger('click')
    await flushPromises()
    expect(recorded(record)).toEqual([
      ['dialogue_completed', { themeId: 'test-theme', dialogueId: 'desk' }],
    ])

    // Relecture à voix haute des deux répliques de l'apprenant, puis fin
    expect(wrapper.text()).toContain('Can I have the key?')
    await wrapper.get('.said').trigger('click')
    await buttons(wrapper, 'Réplique suivante')[0]!.trigger('click')
    expect(wrapper.text()).toContain('I am ready!')
    expect(wrapper.text()).toContain('Je suis prête !')
    await wrapper.get('.said').trigger('click')
    await buttons(wrapper, 'Terminer')[0]!.trigger('click')
    expect(wrapper.emitted('done')).toHaveLength(1)
    expect(record).toHaveBeenCalledTimes(1)
  })

  it('masque la traduction par défaut et l’affiche ligne par ligne', async () => {
    const { wrapper } = mountGaps()
    expect(wrapper.text()).not.toContain('Voici votre clé.')
    const toggles = wrapper.findAll('.tr')
    await toggles[2]!.trigger('click')
    expect(wrapper.text()).toContain('Voici votre clé.')
    expect(wrapper.text()).not.toContain('Je peux avoir la clé ?')
    await toggles[2]!.trigger('click')
    expect(wrapper.text()).not.toContain('Voici votre clé.')
  })
})

describe('GapDialogue : « Je donne ma langue au chat »', () => {
  it('remplit les trous, traduit, fait relire, et n’enregistre rien', async () => {
    const { wrapper, record } = mountGaps()
    // Un trou juste, un trou faux, trois vides
    await tap(wrapper, 'Hello')
    await tap(wrapper, 'key')
    await buttons(wrapper, 'Je donne ma langue au chat')[0]!.trigger('click')
    await flushPromises()
    const gaps = wrapper.findAll('.gap')
    expect(gaps.map((g) => g.text())).toEqual(['Hello', 'room', 'key', 'key', 'ready'])
    expect(gaps.map((g) => g.attributes('data-state'))).toEqual([
      'ok',
      'given',
      'given',
      'given',
      'given',
    ])
    expect(wrapper.text()).toContain('Voici votre clé.')
    // Une réponse donnée ne se vide pas
    await gaps[1]!.trigger('click')
    expect(gaps[1]!.text()).toBe('room')

    await buttons(wrapper, 'Relire mes répliques')[0]!.trigger('click')
    expect(wrapper.text()).not.toContain('Tout est juste')
    await wrapper.get('.said').trigger('click')
    await buttons(wrapper, 'Réplique suivante')[0]!.trigger('click')
    await wrapper.get('.said').trigger('click')
    await buttons(wrapper, 'Terminer')[0]!.trigger('click')
    expect(record).not.toHaveBeenCalled()
    expect(wrapper.emitted('done')).toHaveLength(1)
    expect(wrapper.emitted('done')![0]![0]).toHaveProperty('unfinished')
  })
})
