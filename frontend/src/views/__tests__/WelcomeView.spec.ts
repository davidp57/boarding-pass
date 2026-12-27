import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

import { dismissToast, toasts } from '@/components/ui/toasts'
import { FakeMediaRecorder, FakeRecognition, FakeStream } from '@/services/voice/__tests__/fakes'
import { openTrackCount, resetMicHold } from '@/services/voice/recorder'
import { resetVoiceState } from '@/services/voice/state'

import WelcomeView from '../WelcomeView.vue'
import { memoryStorage, setupGame } from './gameFixture'

vi.mock('@/components/ui/sounds', () => ({ useSounds: () => ({ play: vi.fn() }) }))

const PILOT = 'fighter-pilot'
let getUserMedia: ReturnType<typeof vi.fn>

beforeEach(() => {
  resetMicHold()
  resetVoiceState()
  getUserMedia = vi.fn(async () => new FakeStream())
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:moi')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
})

afterEach(() => {
  for (const t of toasts.value) dismissToast(t.id)
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

async function open(step = 1) {
  const { pinia, profileStore, game } = setupGame({ displayName: '' })
  // Comme le vrai `save` : le profil change tout de suite, le serveur ne répond pas encore
  const save = vi.spyOn(profileStore, 'save').mockImplementation((changes) => {
    profileStore.profile = { ...profileStore.profile!, ...changes }
    return new Promise(() => undefined)
  })
  const record = vi.spyOn(game, 'record').mockResolvedValue()
  const screen = { template: '<p />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: screen },
      { path: '/session', name: 'session', component: screen },
      { path: '/bienvenue', name: 'welcome', component: WelcomeView },
    ],
  })
  await router.push({ name: 'welcome', query: step > 1 ? { etape: step } : {} })
  const wrapper = mount(WelcomeView, {
    attachTo: document.body,
    global: { plugins: [pinia, router] },
  })
  const button = (text: string) => wrapper.findAll('button').find((b) => b.text() === text)!
  const next = async () => {
    await wrapper.get('form').trigger('submit')
    await flushPromises()
  }
  const theme = (city: string) =>
    wrapper.findAll('button.dep').find((b) => b.text().includes(city))!
  return { wrapper, router, profileStore, save, record, button, next, theme }
}

describe('WelcomeView', () => {
  it('remplit le profil étape par étape, sans attendre le réseau, jusqu’à la séance', async () => {
    const { wrapper, router, profileStore, save, record, button, next, theme } = await open()
    await wrapper.get('input').setValue('  you  ')
    await button('Au féminin').trigger('click')
    await next()
    expect(save).toHaveBeenLastCalledWith({ displayName: 'you', genre: 'f' })
    expect(wrapper.get('h1').text()).toBe('Ton niveau')
    expect(document.activeElement).toBe(wrapper.get('h1').element)

    await wrapper.findAll('.level')[1]!.trigger('click')
    await next()
    expect(save).toHaveBeenLastCalledWith({ level: 'intermediate' })

    await theme('Pilote de chasse').trigger('click')
    await next()
    expect(save).toHaveBeenLastCalledWith({ activeThemes: [PILOT] })

    expect(wrapper.get('h1').text()).toBe('Ton micro')
    await next()
    expect(router.currentRoute.value.name).toBe('session')
    // La page du thème « Pilote de chasse » proposera toujours le choix de l'indicatif
    expect(profileStore.profile?.callsign ?? null).toBeNull()
    expect(record).not.toHaveBeenCalled()
  })

  it('un à trois thèmes : « Continuer » attend le premier, le quatrième est refusé', async () => {
    const { wrapper, router, next } = await open(3)
    const submit = () => wrapper.get('button[type="submit"]').attributes('disabled')
    expect(submit()).toBeDefined()
    await next()
    expect(router.currentRoute.value.query.etape).toBe('3')

    const rows = wrapper.findAll('button.dep')
    for (const row of rows.slice(0, 4)) await row.trigger('click')
    expect(submit()).toBeUndefined()
    expect(wrapper.findAll('button.dep[aria-pressed="true"]')).toHaveLength(3)
    expect(toasts.value).toHaveLength(1)
  })

  it('« Plus tard » garde l’étape en cours et mène à l’accueil', async () => {
    const { wrapper, router, profileStore, button, next } = await open()
    await wrapper.get('input').setValue('you')
    await next()
    await wrapper.findAll('.level')[2]!.trigger('click')
    await button('Plus tard').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('home')
    expect(profileStore.profile).toMatchObject({ displayName: 'you', level: 'advanced' })
  })

  it('compte réglé entre-temps sur un autre appareil : le parcours s’efface sans rien écrire', async () => {
    const { router, profileStore, save, button } = await open()
    const untouched = vi.spyOn(profileStore, 'untouched', 'get').mockReturnValue(true)
    vi.spyOn(profileStore, 'refresh').mockImplementation(async () => {
      untouched.mockReturnValue(false)
    })
    await button('Plus tard').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('home')
    expect(save).not.toHaveBeenCalled()
  })

  it('revenir en arrière garde la saisie', async () => {
    const { wrapper, next } = await open()
    await wrapper.get('input').setValue('you')
    await next()
    await wrapper.get('[aria-label="Étape précédente"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.get('h1').text()).toContain('Bienvenue'))
    expect(wrapper.get('input').element.value).toBe('you')
  })
})

describe('étape du micro', () => {
  it('demande l’accès au toucher du bouton seulement, puis propose l’essai', async () => {
    const { wrapper, button } = await open(4)
    expect(getUserMedia).not.toHaveBeenCalled()
    await button('Autoriser le micro').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.mic').exists()).toBe(true))
    expect(getUserMedia).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('Nice to meet you!')
    // Reconnaissance du navigateur : aucune piste ne reste ouverte à côté d'elle
    expect(openTrackCount()).toBe(0)
  })

  it.each([
    ['NotAllowedError', 'Le micro est refusé.'],
    ['NotFoundError', 'Je ne trouve pas de micro libre.'],
  ])('%s : explique « Je l’ai dit » et laisse embarquer', async (name, message) => {
    getUserMedia.mockRejectedValue(Object.assign(new Error('non'), { name }))
    const { wrapper, router, button, next } = await open(4)
    await button('Autoriser le micro').trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain(message))
    expect(wrapper.text()).toContain('dit')
    await next()
    expect(router.currentRoute.value.name).toBe('session')
  })

  it('un navigateur qui ne sait pas écouter : rien à autoriser', async () => {
    vi.stubGlobal('webkitSpeechRecognition', undefined)
    vi.stubGlobal('MediaRecorder', undefined)
    const { wrapper, button } = await open(4)
    expect(button('Autoriser le micro')).toBeUndefined()
    expect(wrapper.text()).toContain('Ce navigateur ne sait pas écouter.')
  })
})
