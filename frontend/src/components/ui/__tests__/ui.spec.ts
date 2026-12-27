import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  aboardFirst,
  destination,
  flightNumber,
  themeDepartures,
} from '@/components/themes/departures'

import BottomSheet from '../BottomSheet.vue'
import DepartureBoard from '../DepartureBoard.vue'
import FlapText from '../FlapText.vue'
import TextField from '../TextField.vue'
import XpBar from '../XpBar.vue'
import { dismissToast, toast, toastLayer, toasts } from '../toasts'

afterEach(() => {
  for (const t of toasts.value) dismissToast(t.id)
  vi.useRealTimers()
})

describe('XpBar', () => {
  it('remplit la part de la valeur entre min et max, bornée', () => {
    const at = (value: number) =>
      mount(XpBar, { props: { value, min: 100, max: 200, label: 'XP', animateIn: false } })
        .get('i')
        .attributes('style')
    expect(at(160)).toContain('width: 60%')
    expect(at(250)).toContain('width: 100%')
    expect(at(50)).toContain('width: 0%')
  })

  it('se présente comme une barre de progression nommée', () => {
    const bar = mount(XpBar, { props: { value: 3, max: 5, label: 'Missions' } })
    expect(bar.attributes()).toMatchObject({
      role: 'progressbar',
      'aria-label': 'Missions',
      'aria-valuenow': '3',
      'aria-valuemax': '5',
    })
  })
})

describe('toasts', () => {
  it('disparaissent après leur durée', () => {
    vi.useFakeTimers()
    toast('Profil enregistré', { duration: 1000 })
    expect(toasts.value.map((t) => t.text)).toEqual(['Profil enregistré'])
    vi.advanceTimersByTime(1000)
    expect(toasts.value).toEqual([])
  })

  it("n'en gardent que trois, les plus récents", () => {
    for (const n of [1, 2, 3, 4]) toast(`message ${n}`)
    expect(toasts.value.map((t) => t.text)).toEqual(['message 2', 'message 3', 'message 4'])
  })
})

describe('FlapText', () => {
  it('garde chaque mot entier et le texte lisible d’un bloc', () => {
    const flap = mount(FlapText, { props: { text: 'Diablo 4 en coop' } })
    expect(flap.findAll('.word').map((w) => w.text())).toEqual(['Diablo', '4', 'en', 'coop'])
    expect(flap.get('.sr-only').text()).toBe('Diablo 4 en coop')
  })
})

describe('DepartureBoard', () => {
  const rows = [
    { id: 'a', code: '102', city: 'Séoul', sub: 'Voyage', on: true },
    { id: 'b', code: '204', city: 'Busan', sub: 'K-dramas', on: false, soon: true },
  ]

  it('indique le statut et émet la ligne touchée', async () => {
    const board = mount(DepartureBoard, { props: { rows } })
    const buttons = board.findAll('button.dep')
    expect(buttons[0]!.attributes('aria-pressed')).toBe('true')
    expect(buttons[0]!.text()).toContain('À bord')
    expect(buttons[1]!.attributes('disabled')).toBeDefined()
    expect(buttons[1]!.text()).toContain('Bientôt')
    await buttons[0]!.trigger('click')
    expect(board.emitted('toggle')).toEqual([['a']])
  })
})

describe('TextField', () => {
  it('un mot de passe s’affiche à la demande, puis se cache', async () => {
    const field = mount(TextField, {
      props: { label: 'Mot de passe', type: 'password', modelValue: 'secret' },
    })
    const button = field.get('button')
    expect(field.get('input').attributes('type')).toBe('password')
    expect(button.attributes()).toMatchObject({ type: 'button', 'aria-pressed': 'false' })
    await button.trigger('click')
    expect(field.get('input').attributes('type')).toBe('text')
    expect(button.attributes('aria-pressed')).toBe('true')
    await button.trigger('click')
    expect(field.get('input').attributes('type')).toBe('password')
  })

  it('un champ ordinaire n’a pas ce bouton', () => {
    const field = mount(TextField, { props: { label: 'Prénom', modelValue: '' } })
    expect(field.find('button').exists()).toBe(false)
  })
})

describe('themeDepartures', () => {
  it('tire la destination du titre et un numéro de vol stable', () => {
    expect(destination('Voyage : aéroport et hôtel')).toBe('Voyage')
    expect(destination('Diablo 4 en coop')).toBe('Diablo 4 en coop')
    expect(flightNumber('travel')).toBe(flightNumber('travel'))
    expect(Number(flightNumber('travel'))).toBeGreaterThanOrEqual(100)
    expect(Number(flightNumber('travel'))).toBeLessThan(1000)
    const rows = themeDepartures([{ id: 't', title: 'Sport : au stade' }], ['t'])
    expect(rows[0]).toMatchObject({ id: 't', city: 'Sport', sub: 'au stade', on: true })
    // Un titre sans détail ne se répète pas ; l'accroche passe devant
    expect(themeDepartures([{ id: 'd', title: 'Diablo' }], [])[0]!.sub).toBe('')
    const [tagged] = themeDepartures(
      [{ id: 't', title: 'Sport : au stade', tagline: 'Courir' }],
      [],
    )
    expect(tagged!.sub).toBe('Courir')
  })

  it('met les thèmes à bord en premier, dans l’ordre du profil', () => {
    const all = ['a', 'b', 'c', 'd'].map((id) => ({ id }))
    expect(aboardFirst(all, ['d', 'gone', 'b']).map((t) => t.id)).toEqual(['d', 'b', 'a', 'c'])
  })
})

describe('BottomSheet', () => {
  it('se ferme par le bouton « Fermer »', async () => {
    const sheet = mount(BottomSheet, {
      props: {
        title: 'Choisir',
        open: true,
        'onUpdate:open': (value: boolean) => sheet.setProps({ open: value }),
      },
      slots: { default: '<p>contenu</p>' },
    })
    expect(sheet.get('h2').text()).toBe('Choisir')
    await sheet.get('button[aria-label="Fermer"]').trigger('click')
    expect(sheet.props('open')).toBe(false)
  })

  function mountOpen() {
    const sheet = mount(BottomSheet, {
      attachTo: document.body,
      props: {
        title: 'Lien',
        open: true,
        'onUpdate:open': (value: boolean) => sheet.setProps({ open: value }),
      },
      slots: { default: '<p class="body">contenu</p>' },
    })
    return sheet
  }

  it('se ferme sur un appui commencé et fini sur le voile', async () => {
    const sheet = mountOpen()
    await flushPromises()
    await sheet.get('dialog').trigger('pointerdown')
    await sheet.get('dialog').trigger('click')
    expect(sheet.props('open')).toBe(false)
    sheet.unmount()
  })

  it('reste ouverte quand une sélection commencée dans le contenu finit sur le voile', async () => {
    const sheet = mountOpen()
    await flushPromises()
    await sheet.get('.body').trigger('pointerdown')
    await sheet.get('dialog').trigger('click')
    expect(sheet.props('open')).toBe(true)
    sheet.unmount()
  })

  it('accueille les toasts tant qu’elle est ouverte', async () => {
    const sheet = mountOpen()
    await flushPromises()
    expect(toastLayer()).toBe(sheet.get('dialog').element)
    await sheet.setProps({ open: false })
    await flushPromises()
    expect(toastLayer()).toBe('body')
    sheet.unmount()
  })
})
