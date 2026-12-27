// Dictionnaire (BIZ-055), avec le vrai serveur : un mot trouvé par la recherche et mis dans le
// carnet sur un appareil est dans le carnet de l'autre, retrait compris.
// Aucun son : Chromium muet, sons de l'app coupés, et le parcours n'appuie sur aucun haut-parleur.

import type { Browser, Page } from '@playwright/test'

import { expect, test } from './fixtures'

import { E2E_ADMIN } from '../playwright.config'

test.use({ launchOptions: { args: ['--mute-audio'] } })

const LEARNER = { username: 'notebook', password: 'long-enough-password' }

/** Un appareil neuf, connecté au compte de l'apprenant. */
async function device(browser: Browser, baseURL: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: { width: 375, height: 667 } })
  const page = await context.newPage()
  expect((await page.request.post('/api/auth/login', { data: LEARNER })).ok()).toBe(true)
  return page
}

test('un mot mis dans le carnet suit l’apprenant sur son autre appareil', async ({
  browser,
  request,
  baseURL,
}) => {
  expect((await request.post('/api/auth/login', { data: E2E_ADMIN })).ok()).toBe(true)
  const invitation = await request.post('/api/admin/invitations', { data: { role: 'learner' } })
  const { token } = (await invitation.json()) as { token: string }
  const created = await request.post('/api/auth/register', { data: { token, ...LEARNER } })
  expect(created.ok()).toBe(true)
  const profile = (await (await request.get('/api/profile')).json()) as Record<string, unknown>
  const muted = { ...profile, soundsEnabled: false, updatedAt: new Date().toISOString() }
  expect((await request.put('/api/profile', { data: muted })).ok()).toBe(true)

  // Le téléphone : chercher par la traduction, ouvrir la carte, toucher l'étoile
  const phone = await device(browser, baseURL!)
  await phone.goto('/dictionnaire')
  await phone.getByLabel('Chercher un mot').fill('OEIL')
  await phone.getByRole('button', { name: 'eye' }).click()
  const card = phone.getByRole('dialog', { name: 'Carte du mot' })
  await expect(card.getByRole('button', { name: 'La phrase' })).toBeVisible()
  const sent = phone.waitForResponse((r) => r.url().includes('/api/events') && r.ok())
  await card.getByRole('button', { name: 'Mettre dans le carnet' }).click()
  await expect(card.getByRole('button', { name: 'Retirer du carnet' })).toBeVisible()
  await sent

  // La tablette : le mot est dans son carnet ; elle l'en retire
  const tablet = await device(browser, baseURL!)
  await tablet.goto('/dictionnaire')
  await tablet.getByRole('button', { name: 'Mon carnet (1)' }).click()
  const list = tablet.getByRole('list', { name: 'Mots du carnet' })
  await list.getByRole('button', { name: 'eye' }).click()
  const removed = tablet.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().includes('/api/events') && r.ok(),
  )
  await tablet.getByRole('button', { name: 'Retirer du carnet' }).click()
  await removed
  await expect(tablet.getByText('Ton carnet est vide')).toBeVisible()

  // Le mot n'est plus dans la liste : le focus revient au carnet, pas en haut de la page
  await tablet.getByRole('button', { name: 'Fermer' }).click()
  await expect(tablet.getByRole('button', { name: 'Mon carnet (0)' })).toBeFocused()

  // De retour sur le téléphone, le carnet est vide
  await phone.goto('/dictionnaire')
  await expect(phone.getByRole('button', { name: 'Mon carnet (0)' })).toBeVisible()

  await phone.context().close()
  await tablet.context().close()
})
