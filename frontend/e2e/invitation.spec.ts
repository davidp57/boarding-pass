// Parcours complet : l'admin crée une invitation par l'API, la personne invitée s'inscrit
// avec le lien, puis arrive sur l'accueil, connectée, avec la navigation basse.

import { expect, test } from '@playwright/test'

import { E2E_ADMIN } from '../playwright.config'

test("invitation créée par l'admin, inscription, accueil", async ({
  page,
  playwright,
  baseURL,
}) => {
  // L'admin a sa propre session, séparée de celle du navigateur
  const admin = await playwright.request.newContext({ baseURL })
  const login = await admin.post('/api/auth/login', { data: E2E_ADMIN })
  expect(login.ok()).toBe(true)
  const invitation = await admin.post('/api/admin/invitations', { data: { role: 'learner' } })
  expect(invitation.status()).toBe(201)
  const { token } = (await invitation.json()) as { token: string }
  await admin.dispose()

  // Sans session, l'app demande la connexion
  await page.goto('/')
  await expect(page).toHaveURL(/\/connexion$/)

  // Le lien d'invitation ouvre l'inscription
  await page.goto(`/invitation/${token}`)
  await expect(page.getByRole('heading', { name: "Ta carte d'embarquement" })).toBeVisible()
  await page.getByLabel('Identifiant').fill('you')
  await page.getByLabel('Mot de passe', { exact: true }).fill('long-enough-password')
  await page.getByLabel('Mot de passe, encore une fois').fill('long-enough-password')
  await page.getByRole('button', { name: 'Créer mon compte' }).click()

  // Accueil, connecté
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Hello/)
  const nav = page.getByRole('navigation', { name: 'Navigation principale' })
  await expect(nav.getByRole('link')).toHaveText(['Accueil', 'Thèmes', 'Défi à deux', 'Progrès'])

  // La navigation mène aux autres écrans, et la session tient au rechargement
  await nav.getByRole('link', { name: 'Thèmes' }).click()
  await expect(page.getByRole('heading', { name: 'Thèmes' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Thèmes' })).toBeVisible()

  // Le lien d'invitation ne sert qu'une fois
  await page.goto(`/invitation/${token}`)
  await page.getByLabel('Identifiant').fill('someone')
  await page.getByLabel('Mot de passe', { exact: true }).fill('long-enough-password')
  await page.getByLabel('Mot de passe, encore une fois').fill('long-enough-password')
  await page.getByRole('button', { name: 'Créer mon compte' }).click()
  await expect(page.getByRole('alert')).toContainText("n'est plus valable")
})
