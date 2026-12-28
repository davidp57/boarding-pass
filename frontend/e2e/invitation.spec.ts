// Du lien d'invitation à la première séance : l'admin crée une invitation par l'API, la personne
// invitée s'inscrit, passe les quatre étapes du parcours d'accueil et arrive sur le départ de sa
// séance. Puis les chemins de côté : « Plus tard », micro refusé, compte déjà réglé.
// Aucun son : voir `fixtures.ts`, synthèse vocale retirée.

import type { Page } from '@playwright/test'

import { expect, test } from './fixtures'

import { E2E_ADMIN } from '../playwright.config'
import { playUntil } from './support'

let invite: () => Promise<string>

test.beforeEach(async ({ page, playwright, baseURL }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true })
    // Micro accordé, et muet : la machine de test n'en a pas toujours un
    navigator.mediaDevices.getUserMedia = () =>
      Promise.resolve(new AudioContext().createMediaStreamDestination().stream)
  })
  invite = async () => {
    // L'admin a sa propre session, séparée de celle du navigateur
    const admin = await playwright.request.newContext({ baseURL })
    expect((await admin.post('/api/auth/login', { data: E2E_ADMIN })).ok()).toBe(true)
    const invitation = await admin.post('/api/admin/invitations', { data: { role: 'learner' } })
    expect(invitation.status()).toBe(201)
    const { token } = (await invitation.json()) as { token: string }
    await admin.dispose()
    return token
  }
})

/**
 * Ce navigateur sait capter la voix. Le WebKit de Playwright ne le sait pas sur toutes les machines
 * (ni `MediaRecorder` ni reconnaissance sous Windows) : l'app y propose « Je l'ai dit ».
 */
const canListen = (page: Page) =>
  page.evaluate(
    () =>
      typeof MediaRecorder !== 'undefined' ||
      'SpeechRecognition' in window ||
      'webkitSpeechRecognition' in window,
  )

/** S'inscrit avec un lien neuf, et arrive sur le parcours d'accueil. */
async function register(page: Page, username: string): Promise<string> {
  const token = await invite()
  await page.goto(`/invitation/${token}`)
  await expect(page.getByRole('heading', { name: "Ta carte d'embarquement" })).toBeVisible()
  await page.getByLabel('Identifiant').fill(username)
  // Un seul champ, que l'on peut relire
  await expect(page.locator('input[type="password"]')).toHaveCount(1)
  await page.getByLabel('Mot de passe', { exact: true }).fill('long-enough-password')
  await page.getByRole('button', { name: 'Afficher le mot de passe' }).click()
  await expect(page.locator('input[type="password"]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Créer mon compte' }).click()
  await expect(page).toHaveURL(/\/bienvenue$/)
  await expect(page.getByRole('heading', { name: 'Bienvenue à bord' })).toBeVisible()
  return token
}

const proceed = (page: Page) => page.getByRole('button', { name: 'Continuer' }).click()
const title = (page: Page) => page.getByRole('heading', { level: 1 })

/** Le profil tel que le serveur l'a reçu. */
async function serverProfile(page: Page): Promise<Record<string, unknown>> {
  return (await (await page.request.get('/api/profile')).json()) as Record<string, unknown>
}

test('invitation, inscription, parcours d’accueil, départ de la première séance', async ({
  page,
}) => {
  // Sans session, l'app demande la connexion
  await page.goto('/')
  await expect(page).toHaveURL(/\/connexion$/)
  const token = await register(page, 'you')

  await page.getByLabel("Ton prénom dans l'app").fill('Passager')
  await page.getByRole('button', { name: 'Au féminin' }).click()
  await proceed(page)
  await expect(title(page)).toHaveText('Ton niveau')

  // Le bouton retour du navigateur revient d'une étape, la saisie est gardée
  await page.goBack()
  await expect(page.getByLabel("Ton prénom dans l'app")).toHaveValue('Passager')
  await proceed(page)
  await page.getByRole('button', { name: /^Débutant/ }).click()
  await proceed(page)

  await expect(title(page)).toHaveText('Tes destinations')
  await expect(page.getByRole('button', { name: 'Continuer' })).toBeDisabled()
  await page.getByRole('button', { name: /Voyage/ }).click()
  await proceed(page)

  await expect(title(page)).toHaveText('Ton micro')
  if (await canListen(page)) {
    await page.getByRole('button', { name: 'Autoriser le micro' }).click()
    await expect(page.getByRole('button', { name: 'Parler dans le micro' })).toBeVisible()
  } else await expect(page.getByText('Ce navigateur ne sait pas écouter.')).toBeVisible()
  await page.getByRole('button', { name: 'Embarquer' }).click()

  // Le départ de la séance, avec un programme
  await expect(page).toHaveURL(/\/session$/)
  await expect(page.getByRole('heading', { name: /^Ta séance de [1-9]\d* min$/ })).toBeVisible()
  await expect(page.getByText('Mots nouveaux', { exact: true })).toBeVisible()
  await expect
    .poll(() => serverProfile(page))
    .toMatchObject({
      displayName: 'Passager',
      genre: 'f',
      level: 'beginner',
      activeThemes: ['travel-airport-hotel'],
    })

  // Le parcours ne revient plus ; la navigation mène aux autres écrans
  await page.goto('/')
  await expect(title(page)).toHaveText('Hello, Passager')
  const nav = page.getByRole('navigation', { name: 'Navigation principale' })
  await expect(nav.getByRole('link')).toHaveText([
    'Accueil',
    'Thèmes',
    'Dico : dictionnaire',
    'Défi à deux',
    'Progrès',
  ])
  await nav.getByRole('link', { name: 'Thèmes' }).click()
  await expect(page.getByRole('heading', { name: 'Thèmes' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Thèmes' })).toBeVisible()

  // Le lien ne sert qu'une fois : un message, et aucun formulaire
  await page.goto(`/invitation/${token}`)
  await expect(page.getByRole('alert')).toContainText('a expiré ou a déjà servi')
  await expect(page.getByLabel('Identifiant')).toHaveCount(0)

  // Un lien neuf avec cette session ouverte : l'app prévient d'abord
  await page.goto(`/invitation/${await invite()}`)
  await expect(page.getByText('en tant que you')).toBeVisible()
  await expect(page.getByLabel('Identifiant')).toHaveCount(0)
})

test('« Plus tard » à l’étape 2 garde le prénom, et le parcours ne revient plus', async ({
  page,
}) => {
  await register(page, 'later')
  await page.getByLabel("Ton prénom dans l'app").fill('Passager')
  await proceed(page)
  await page.getByRole('button', { name: 'Plus tard' }).click()
  await expect(title(page)).toHaveText('Hello, Passager')
  await expect.poll(() => serverProfile(page)).toMatchObject({ displayName: 'Passager' })
  // Sans thème, le bouton principal mène au choix des thèmes
  await expect(page.getByRole('link', { name: 'Choisir mes thèmes' })).toBeVisible()
  await page.goto('/bienvenue')
  await expect(title(page)).toHaveText('Hello, Passager')
})

test('micro refusé : l’étape 4 l’explique, et la première séance se fait sans lui', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await page.addInitScript(() => {
    const counter = window as unknown as { micCalls: number }
    counter.micCalls = 0
    navigator.mediaDevices.getUserMedia = () => {
      counter.micCalls += 1
      return Promise.reject(new DOMException('refusé', 'NotAllowedError'))
    }
  })
  // Profil neuf, sons de l'app coupés
  await page.route('**/api/profile', async (route) => {
    if (route.request().method() !== 'GET') return route.continue()
    const response = await route.fetch()
    const profile = (await response.json()) as Record<string, unknown>
    await route.fulfill({ response, json: { ...profile, soundsEnabled: false } })
  })
  await register(page, 'no-mic')
  test.skip(
    !(await canListen(page)),
    'Ce WebKit ne sait pas capter la voix (ni MediaRecorder ni reconnaissance) : rien à refuser',
  )
  await proceed(page)
  await proceed(page)
  await page.getByRole('button', { name: /Voyage/ }).click()
  await proceed(page)
  await page.getByRole('button', { name: 'Autoriser le micro' }).click()
  await expect(page.getByText('Le micro est refusé.')).toBeVisible()
  await expect(page.getByText(/Je l'ai\s+dit/)).toBeVisible()
  await page.getByRole('button', { name: 'Embarquer' }).click()
  await expect(page.getByRole('heading', { name: /^Ta séance de/ })).toBeVisible()

  // « Je ne peux pas parler », puis toute la séance : le micro n'est plus jamais demandé
  const micCalls = () => page.evaluate(() => (window as unknown as { micCalls: number }).micCalls)
  expect(await micCalls()).toBe(1)
  await page.getByRole('switch', { name: /Je ne peux pas parler/ }).click()
  await page.getByRole('button', { name: 'Embarquer' }).click()
  await expect(page.getByRole('progressbar', { name: 'Progression de la séance' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Parler dans le micro' })).toHaveCount(0)
  const summary = page.getByRole('heading', { name: 'Séance bouclée !' })
  await playUntil(page, 'said', () => summary.isVisible())
  expect(await micCalls()).toBe(1)
})

test('un compte déjà réglé n’entre jamais dans le parcours', async ({ page }) => {
  await register(page, 'settled')
  const saved = await page.request.put('/api/profile', {
    data: { ...(await serverProfile(page)), updatedAt: new Date().toISOString() },
  })
  expect(saved.ok()).toBe(true)
  // Le profil arrive en retard : l'accueil reste l'accueil, avant comme après
  await page.route('**/api/profile', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000))
    await route.continue()
  })
  const visited: string[] = []
  page.on('framenavigated', (frame) => visited.push(new URL(frame.url()).pathname))
  const arrived = page.waitForResponse('**/api/profile')
  await page.goto('/')
  await arrived
  await expect(title(page)).toHaveText(/^Hello/)
  expect(visited).not.toContain('/bienvenue')
  await page.goto('/bienvenue')
  await expect(page).toHaveURL(/\/$/)
})
