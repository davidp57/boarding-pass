import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import { useAuthStore } from '@/stores/auth'

import router, { redirectTarget } from '../index'

function signIn(role: 'admin' | 'learner' = 'learner') {
  const auth = useAuthStore()
  auth.account = { id: 1, username: 'you', role, createdAt: '2026-12-20T00:00:00Z' }
  auth.status = 'authenticated'
}

beforeEach(async () => {
  setActivePinia(createPinia())
})

describe('garde des routes', () => {
  it('renvoie vers la connexion sans session, en gardant la page demandée', async () => {
    useAuthStore().status = 'anonymous'
    await router.push('/progres')
    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/progres')
  })

  it('attend la fin de la vérification de session avant de trancher', async () => {
    const auth = useAuthStore()
    auth.status = 'unknown'
    const navigation = router.push('/themes')
    signIn()
    await navigation
    expect(router.currentRoute.value.name).toBe('themes')
  })

  it("laisse ouvertes l'inscription et la réinitialisation", async () => {
    useAuthStore().status = 'anonymous'
    await router.push('/invitation/abc')
    expect(router.currentRoute.value.name).toBe('register')
    await router.push('/reinitialisation/xyz')
    expect(router.currentRoute.value.name).toBe('reset')
  })

  it('réserve la page admin au rôle admin', async () => {
    signIn('learner')
    await router.push('/admin')
    expect(router.currentRoute.value.name).toBe('home')
    signIn('admin')
    await router.push('/admin')
    expect(router.currentRoute.value.name).toBe('admin')
  })

  it("réserve la page d'écoute des voix au rôle admin", async () => {
    signIn('learner')
    await router.push('/ecoute')
    expect(router.currentRoute.value.name).toBe('home')
    signIn('admin')
    await router.push('/ecoute')
    expect(router.currentRoute.value.name).toBe('listen')
  })

  it('quitte la page de connexion quand la session est ouverte', async () => {
    signIn()
    await router.push('/connexion?redirect=/defi')
    expect(router.currentRoute.value.name).toBe('duo')
  })
})

describe('redirectTarget', () => {
  it("n'accepte qu'un chemin de l'app", () => {
    const at = (redirect: unknown) =>
      redirectTarget({ query: { redirect } } as unknown as Parameters<typeof redirectTarget>[0])
    expect(at('/progres')).toBe('/progres')
    expect(at('//evil.example')).toBe('/')
    expect(at('https://evil.example')).toBe('/')
    expect(at('/\\evil.example')).toBe('/')
    expect(at('/themes?x=1#y')).toBe('/themes?x=1#y')
    expect(at(undefined)).toBe('/')
  })
})
