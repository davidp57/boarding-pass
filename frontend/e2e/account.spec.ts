// Réglages, apparence, « Mon compte » et écran « Comptes », contre le vrai serveur : cookies des
// autres appareils, base locale effacée, réponse perdue.
// Aucun son : Chromium muet, synthèse vocale retirée.
import type { APIRequestContext, Browser, Page } from '@playwright/test'

import { E2E_ADMIN } from '../playwright.config'
import { expect, test } from './fixtures'

const PASSWORD = 'long-enough-password'

test.use({ launchOptions: { args: ['--mute-audio'] }, viewport: { width: 375, height: 667 } })
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true })
  })
})

async function adminApi(browser: Browser, baseURL: string): Promise<APIRequestContext> {
  const context = await browser.newContext({ baseURL })
  expect((await context.request.post('/api/auth/login', { data: E2E_ADMIN })).ok()).toBe(true)
  return context.request
}

/** Un compte déjà réglé, dont `page` tient la session. */
async function account(page: Page, admin: APIRequestContext, username: string): Promise<void> {
  const link = await admin.post('/api/admin/invitations', { data: { role: 'learner' } })
  const { token } = (await link.json()) as { token: string }
  const created = await page.request.post('/api/auth/register', {
    data: { token, username, password: PASSWORD },
  })
  expect(created.status()).toBe(201)
  const profile = (await (await page.request.get('/api/profile')).json()) as object
  const saved = await page.request.put('/api/profile', {
    data: { ...profile, updatedAt: new Date().toISOString() },
  })
  expect(saved.ok()).toBe(true)
}

/** Ce que l'appareil garde encore. */
const traces = (page: Page) =>
  page.evaluate(async () => ({
    databases: (await indexedDB.databases()).map((d) => d.name),
    keys: Object.keys(localStorage),
  }))

const heading = (page: Page) => page.getByRole('heading', { level: 1 })

test('les sous-pages, le bouton retour et les anciens liens', async ({
  page,
  browser,
  baseURL,
}) => {
  await account(page, await adminApi(browser, baseURL!), 'settings')
  await page.goto('/reglages')
  for (const name of [
    'Toi',
    'Voix et micro',
    'Affichage et sons',
    'Récompenses réelles',
    "Mon compte et l'app",
  ]) {
    await page.getByRole('link', { name: new RegExp(`^${name}`) }).click()
    await expect(heading(page)).toHaveText(name)
    // Rien ne dépasse sur le côté
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBe(0)
    await page.goBack()
    await expect(heading(page)).toHaveText('Réglages')
  }
  await page.goto('/reglages#s-themes')
  await expect(page).toHaveURL(/\/themes$/)
  await page.goto('/reglages#s-rewards')
  await expect(heading(page)).toHaveText('Récompenses réelles')
})

test('apparence sombre sur un téléphone en clair, dès le premier affichage', async ({
  page,
  browser,
  baseURL,
}) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await account(page, await adminApi(browser, baseURL!), 'dark')
  await page.goto('/reglages/affichage')
  await page.getByRole('button', { name: 'Sombre' }).click()
  // L'app ne démarre pas : ce qu'on voit ne vient que de la page et de son script
  await page.route('**/assets/*.js', (route) => route.abort())
  await page.goto('/')
  const seen = await page.evaluate(() => ({
    scheme: getComputedStyle(document.documentElement).colorScheme,
    bar: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) =>
      m.getAttribute('content'),
    ),
  }))
  expect(seen).toEqual({ scheme: 'dark', bar: ['#17112b', '#17112b'] })
})

test('changer de mot de passe ne déconnecte que les autres appareils', async ({
  page,
  browser,
  baseURL,
}) => {
  await account(page, await adminApi(browser, baseURL!), 'changer')
  const other = await browser.newContext({ baseURL })
  const login = (password: string) =>
    other.request.post('/api/auth/login', { data: { username: 'changer', password } })
  expect((await login(PASSWORD)).ok()).toBe(true)

  await page.goto('/reglages/compte')
  await page.getByRole('button', { name: 'Changer mon mot de passe' }).click()
  await page.getByLabel('Mot de passe actuel').fill(PASSWORD)
  await page.getByLabel('Nouveau mot de passe').fill('password123')
  await page.getByRole('button', { name: 'Changer le mot de passe' }).click()
  await expect(page.getByRole('alert')).toContainText('trop courant')
  await page.getByLabel('Nouveau mot de passe').fill('un-autre-mot-de-passe')
  await page.getByRole('button', { name: 'Changer le mot de passe' }).click()
  await expect(page.getByText('Mot de passe changé')).toBeVisible()

  expect((await other.request.get('/api/auth/me')).status()).toBe(401)
  await page.reload()
  await expect(heading(page)).toHaveText("Mon compte et l'app")
  expect((await login(PASSWORD)).status()).toBe(401)
  expect((await login('un-autre-mot-de-passe')).ok()).toBe(true)

  await page.getByRole('button', { name: 'Déconnecter mes autres appareils' }).click()
  await expect(page.getByText('Tes autres appareils sont déconnectés.')).toBeVisible()
  expect((await other.request.get('/api/auth/me')).status()).toBe(401)
  expect((await page.request.get('/api/auth/me')).ok()).toBe(true)
  await other.close()
})

for (const lost of [false, true]) {
  test(`supprimer son compte${lost ? ', réponse perdue en route' : ''}`, async ({
    page,
    browser,
    baseURL,
  }) => {
    const username = lost ? 'gone-lost' : 'gone'
    const admin = await adminApi(browser, baseURL!)
    await account(page, admin, username)
    await page.goto('/reglages/compte')
    await expect(heading(page)).toHaveText("Mon compte et l'app")
    expect((await traces(page)).databases).toHaveLength(1)
    if (lost) {
      // Le serveur supprime, l'appareil n'en sait rien
      await page.route('**/api/auth/me', async (route) => {
        if (route.request().method() !== 'DELETE') return route.continue()
        await route.fetch()
        await route.abort()
      })
    }
    await page.getByRole('button', { name: 'Supprimer mon compte' }).click()
    const confirm = page.getByRole('button', { name: 'Supprimer mon compte pour toujours' })
    await expect(confirm).toBeDisabled()
    await page.getByLabel('Ton mot de passe, pour confirmer').fill('mauvais')
    if (!lost) {
      await confirm.click()
      await expect(page.getByRole('alert')).toContainText("n'est pas le bon")
    }
    await page.getByLabel('Ton mot de passe, pour confirmer').fill(PASSWORD)
    await confirm.click()
    await expect(page).toHaveURL(/\/connexion/)
    await expect.poll(() => traces(page)).toEqual({ databases: [], keys: [] })
    const users = (await (await admin.get('/api/admin/users')).json()) as { username: string }[]
    expect(users.map((u) => u.username)).not.toContain(username)
  })
}

test('l’admin retire une invitation, désactive, réactive et supprime un compte', async ({
  page,
  browser,
  baseURL,
}) => {
  const admin = await adminApi(browser, baseURL!)
  const learner = await (await browser.newContext({ baseURL })).newPage()
  await account(learner, admin, 'managed')
  expect((await page.request.post('/api/auth/login', { data: E2E_ADMIN })).ok()).toBe(true)
  await page.goto('/admin')

  await page.getByRole('button', { name: "Créer un lien d'invitation" }).click()
  const token = (await page.getByTestId('shown-link').innerText()).split('/').pop()!
  await page.getByRole('button', { name: 'Fermer' }).last().click()
  await page
    .getByRole('button', { name: /^Retirer l'invitation/ })
    .first()
    .click()
  await expect(page.getByText('Invitation retirée')).toBeVisible()
  expect((await page.request.get(`/api/auth/invitations/${token}`)).status()).toBe(404)

  const manage = page.getByRole('button', { name: 'Gérer managed' })
  await manage.click()
  await page.getByRole('button', { name: 'Désactiver le compte' }).click()
  await expect(page.getByText('Désactivé le')).toBeVisible()
  expect((await learner.request.get('/api/auth/me')).status()).toBe(401)
  const login = () =>
    learner.request.post('/api/auth/login', { data: { username: 'managed', password: PASSWORD } })
  expect((await login()).status()).toBe(401)

  await manage.click()
  await page.getByRole('button', { name: 'Réactiver le compte' }).click()
  await expect(page.getByText('Désactivé le')).toHaveCount(0)
  expect((await login()).ok()).toBe(true)

  await manage.click()
  await page.getByRole('button', { name: 'Supprimer le compte' }).click()
  await page.getByLabel(/Écris « managed »/).fill('managed')
  await page.getByRole('button', { name: 'Supprimer pour toujours' }).click()
  await expect(manage).toHaveCount(0)
  expect((await login()).status()).toBe(401)
})
