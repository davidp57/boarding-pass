import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Profile } from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import { useProfileStore } from '@/stores/profile'

import router, { leadNewcomers, redirectTarget } from '../index'

vi.mock('virtual:pwa-register', () => ({ registerSW: () => vi.fn() }))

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

describe("parcours d'accueil", () => {
  /** Profil tel que le store le rend ; `untouched` se teste avec le store (session.spec). */
  function profile(untouched: boolean) {
    const store = useProfileStore()
    vi.spyOn(store, 'untouched', 'get').mockReturnValue(untouched)
    store.profile = { displayName: '' } as Profile
    return store
  }

  it('un compte neuf passe par le parcours, et y change d’étape', async () => {
    signIn()
    const store = profile(true)
    await router.push('/themes')
    expect(router.currentRoute.value.name).toBe('themes')
    await router.push('/')
    expect(router.currentRoute.value.name).toBe('welcome')
    // La première étape a modifié le profil : la suite reste ouverte
    vi.spyOn(store, 'untouched', 'get').mockReturnValue(false)
    await router.push('/bienvenue?etape=2')
    expect(router.currentRoute.value.query.etape).toBe('2')
    await router.push('/')
    expect(router.currentRoute.value.name).toBe('home')
  })

  it('un profil déjà modifié, ou pas encore arrivé, n’y entre pas', async () => {
    signIn()
    await router.push('/themes')
    await router.push('/bienvenue')
    expect(router.currentRoute.value.name).toBe('home')
    profile(false)
    await router.push('/themes')
    await router.push('/bienvenue')
    expect(router.currentRoute.value.name).toBe('home')
  })
})

describe('leadNewcomers', () => {
  it('le profil arrive après l’accueil : le parcours prend sa place', async () => {
    signIn()
    await router.push('/')
    expect(router.currentRoute.value.name).toBe('home')
    const fresh = { displayName: '', updatedAt: '1970-01-01T00:00:00Z' }
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(fresh), { status: 200 })),
    )
    const stop = leadNewcomers()
    await useProfileStore().refresh()
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('welcome'))
    stop()
    vi.unstubAllGlobals()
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
