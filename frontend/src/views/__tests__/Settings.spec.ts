// Réglages en sous-pages, « Mon compte » et écran « Comptes » de l'admin.
import { flushPromises, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError, NetworkError, WRONG_PASSWORD, type AdminAccount } from '@/services/api'
import { formerSection } from '@/router'
import router from '@/router'
import { DeletionUnconfirmed, useAuthStore } from '@/stores/auth'

import AdminView from '../AdminView.vue'
import SettingsView from '../SettingsView.vue'
import AccountSettings from '../settings/AccountSettings.vue'
import DisplaySettings from '../settings/DisplaySettings.vue'
import { memoryStorage, mountScreen, setupGame, TRAVEL } from './gameFixture'

const replace = vi.fn()
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRouter: () => ({ push: vi.fn(), replace }),
}))
vi.mock('virtual:pwa-register', () => ({ registerSW: () => vi.fn() }))

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  replace.mockClear()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  delete document.documentElement.dataset.theme
  document.body.innerHTML = ''
})

const button = (wrapper: VueWrapper, text: string) =>
  wrapper.findAll('button').find((b) => b.text() === text)!

describe('page d’entrée', () => {
  it('une ligne par sous-page, avec la valeur courante', () => {
    localStorage.setItem('bp.appearance', 'dark')
    const { pinia } = setupGame({
      level: 'intermediate',
      voice: 'en-GB',
      soundsEnabled: true,
      activeThemes: [TRAVEL],
      rewards: [{ id: 'r', label: 'Ciné', xp: 100 }],
    })
    const wrapper = mountScreen(SettingsView, pinia)
    const rows = wrapper.findAll('.row').map((r) => r.get('small').text())
    expect(rows).toEqual([
      'Niveau intermédiaire',
      'Voix britannique',
      'Apparence sombre, sons du jeu activés',
      '1 récompense',
      'you',
      '1 thème à bord',
    ])
    const targets = wrapper.findAllComponents(RouterLinkStub).map((l) => l.props('to'))
    for (const name of ['me', 'voice', 'display', 'rewards', 'account']) {
      expect(targets).toContainEqual({ name: `settings-${name}` })
      expect(router.hasRoute(`settings-${name}`)).toBe(true)
    }
    expect(targets).toContainEqual({ name: 'themes' })
  })

  it('les anciens liens vers une section arrivent au bon endroit', () => {
    expect(formerSection('#s-themes')).toEqual({ name: 'themes' })
    expect(formerSection('#indicatif')).toEqual({ name: 'settings-me', hash: '#indicatif' })
    expect(formerSection('')).toBeUndefined()
  })
})

it('l’apparence s’applique tout de suite et reste sur l’appareil', async () => {
  const { pinia, profileStore } = setupGame()
  const save = vi.spyOn(profileStore, 'save')
  const wrapper = mountScreen(DisplaySettings, pinia)
  await button(wrapper, 'Sombre').trigger('click')
  expect(document.documentElement.dataset.theme).toBe('dark')
  expect(localStorage.getItem('bp.appearance')).toBe('dark')
  await button(wrapper, 'Automatique').trigger('click')
  expect(document.documentElement.dataset.theme).toBeUndefined()
  expect(save).not.toHaveBeenCalled()
})

describe('mon compte', () => {
  function open() {
    const { pinia } = setupGame()
    const auth = useAuthStore()
    auth.changePassword = vi.fn(async () => undefined)
    auth.deleteAccount = vi.fn(async () => undefined)
    return { auth, wrapper: mountScreen(AccountSettings, pinia) }
  }
  const sheet = (wrapper: VueWrapper, i: number) => wrapper.findAll('dialog')[i]!

  it.each([
    [new ApiError(401, WRONG_PASSWORD), "n'est pas le bon"],
    [new ApiError(422, [{ type: 'password_too_common' }]), 'trop courant'],
    [new ApiError(422, [{ type: 'password_is_username' }]), 'différent de ton identifiant'],
    [new ApiError(429, 'trop', 600), '10 minutes'],
    [new NetworkError('perdue'), 'essaie ton nouveau mot de passe'],
  ])('mot de passe refusé : %s', async (error, message) => {
    const { auth, wrapper } = open()
    auth.changePassword = vi.fn().mockRejectedValue(error)
    const form = sheet(wrapper, 0)
    const fields = form.findAll('input[type="password"]')
    await fields[0]!.setValue('ancien')
    await fields[1]!.setValue('neuf-cars')
    await form.get('form').trigger('submit')
    expect(auth.changePassword).not.toHaveBeenCalled()
    await fields[1]!.setValue('dix-caract')
    await form.get('form').trigger('submit')
    await flushPromises()
    expect(form.get('[role="alert"]').text()).toContain(message)
  })

  it('mot de passe changé : conseille de vérifier qu’il est gardé, et le conseil reste', async () => {
    const { wrapper } = open()
    const advice = () =>
      wrapper
        .findAll('[role="status"]')
        .map((s) => s.text())
        .join(' ')
    expect(advice()).not.toContain('Avant de te déconnecter')
    const form = sheet(wrapper, 0)
    const fields = form.findAll('input[type="password"]')
    await fields[0]!.setValue('ancien')
    await fields[1]!.setValue('dix-caract')
    await form.get('form').trigger('submit')
    await flushPromises()
    expect(advice()).toContain('Avant de te déconnecter')
  })

  it('exporte la progression sans passer par la suppression du compte', async () => {
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    const { wrapper } = open()
    await wrapper
      .findAll('section button')
      .find((b) => b.text() === 'Exporter ma progression')!
      .trigger('click')
    expect(click).toHaveBeenCalledTimes(1)
  })

  it('supprime avec le mot de passe, puis mène à la connexion', async () => {
    const { auth, wrapper } = open()
    const form = sheet(wrapper, 1)
    expect(form.text()).toContain('Exporter ma progression')
    await form.get('form').trigger('submit')
    expect(auth.deleteAccount).not.toHaveBeenCalled()
    await form.get('input[type="password"]').setValue('secret')
    await form.get('form').trigger('submit')
    await flushPromises()
    expect(auth.deleteAccount).toHaveBeenCalledWith('secret')
    expect(replace).toHaveBeenCalledWith({ name: 'login' })
  })

  it.each([
    [new ApiError(409, 'dernier admin du serveur'), 'seul admin'],
    [new DeletionUnconfirmed(), 'je ne sais pas si ton compte est supprimé'],
    [new NetworkError('hors ligne'), 'demande le réseau'],
  ])('suppression en échec : %s', async (error, message) => {
    const { auth, wrapper } = open()
    auth.deleteAccount = vi.fn().mockRejectedValue(error)
    const form = sheet(wrapper, 1)
    await form.get('input[type="password"]').setValue('secret')
    await form.get('form').trigger('submit')
    await flushPromises()
    expect(form.get('[role="alert"]').text()).toContain(message)
    expect(replace).not.toHaveBeenCalled()
  })
})

describe('comptes, pour l’admin', () => {
  const day = '2026-12-01T10:00:00Z'
  const user = (id: number, username: string, more: Partial<AdminAccount> = {}): AdminAccount => ({
    id,
    username,
    role: 'learner',
    createdAt: day,
    disabledAt: null,
    lastActivityAt: null,
    ...more,
  })

  async function open(users: AdminAccount[]) {
    const { pinia } = setupGame()
    useAuthStore().account!.role = 'admin'
    const invitations = [{ id: 5, role: 'learner', createdAt: day, expiresAt: day }]
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        const path = url.replace('/api/admin', '')
        if (init.method !== 'GET') {
          calls.push(`${init.method} ${path}`)
          if (path.startsWith('/invitations/')) invitations.length = 0
          return new Response(null, { status: 204 })
        }
        return new Response(JSON.stringify(path === '/users' ? users : invitations))
      }),
    )
    const wrapper = mountScreen(AdminView, pinia)
    await flushPromises()
    return { wrapper, calls }
  }

  it('montre l’activité et les invitations, et en retire une', async () => {
    const { wrapper, calls } = await open([
      user(1, 'lou', { lastActivityAt: day }),
      user(2, 'sam', { disabledAt: day }),
    ])
    const rows = wrapper.findAll('[aria-labelledby="h-users"] li').map((r) => r.text())
    expect(rows[0]).toContain('Dernière activité : le')
    expect(rows[1]).toContain('Dernière activité : jamais')
    expect(rows[1]).toContain('Désactivé')
    await wrapper.get('[aria-label^="Retirer l\'invitation"]').trigger('click')
    await flushPromises()
    expect(calls).toEqual(['DELETE /invitations/5'])
    expect(wrapper.text()).not.toContain('Invitations en cours')
  })

  it('supprime seulement quand l’identifiant est recopié', async () => {
    const { wrapper, calls } = await open([user(1, 'lou')])
    await wrapper.get('[aria-label="Gérer lou"]').trigger('click')
    await button(wrapper, 'Supprimer le compte').trigger('click')
    await wrapper.get('dialog input').setValue('lo')
    await wrapper.get('dialog form').trigger('submit')
    expect(calls).toEqual([])
    await wrapper.get('dialog input').setValue('Lou')
    await wrapper.get('dialog form').trigger('submit')
    await flushPromises()
    expect(calls).toEqual(['DELETE /users/1'])
  })

  it('son propre compte : ni désactiver, ni supprimer', async () => {
    const { wrapper } = await open([user(7, 'you', { role: 'admin' })])
    await wrapper.get('[aria-label="Gérer you"]').trigger('click')
    expect(button(wrapper, 'Lien de mot de passe')).toBeTruthy()
    expect(button(wrapper, 'Désactiver le compte')).toBeUndefined()
    expect(button(wrapper, 'Supprimer le compte')).toBeUndefined()
  })
})
