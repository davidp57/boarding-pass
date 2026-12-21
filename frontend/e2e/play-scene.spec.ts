// Parcours complet de la scène jouée : une personne invitée s'inscrit, ouvre le check-in à Séoul
// sur `/play/travel-airport-hotel/scene` et le joue jusqu'au bout sur un navigateur qui ne sait
// pas écouter. Le repli « Je l'ai dit » remplace le micro ; l'app lit l'autre rôle et enchaîne
// seule. La fin montre l'XP gagnée, et `scene_played` arrive au serveur.

import { expect, test } from '@playwright/test'

import { E2E_ADMIN } from '../playwright.config'

/** Répliques de l'apprenant dans `seoul-check-in`. */
const LEARNER_LINES = 6

// Aucun son pendant les tests : Chromium muet, en plus des voix retirées ci-dessous
test.use({ launchOptions: { args: ['--mute-audio'] } })

test('joue la scène du check-in avec le repli « Je l’ai dit »', async ({
  page,
  playwright,
  baseURL,
}) => {
  test.setTimeout(120_000)

  // Navigateur sans reconnaissance ni synthèse vocales, ni enregistreur (sans lui, pas de
  // reconnaissance par le serveur non plus) : le cas du repli, et pas un son
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>
    const apis = [
      'SpeechRecognition',
      'webkitSpeechRecognition',
      'speechSynthesis',
      'MediaRecorder',
    ]
    for (const api of apis) {
      delete w[api]
      Object.defineProperty(window, api, { value: undefined, configurable: true })
    }
  })

  const admin = await playwright.request.newContext({ baseURL })
  expect((await admin.post('/api/auth/login', { data: E2E_ADMIN })).ok()).toBe(true)
  const invitation = await admin.post('/api/admin/invitations', { data: { role: 'learner' } })
  const { token } = (await invitation.json()) as { token: string }
  await admin.dispose()

  await page.goto(`/invitation/${token}`)
  await page.getByLabel('Identifiant').fill('scene-player')
  await page.getByLabel('Mot de passe', { exact: true }).fill('long-enough-password')
  await page.getByLabel('Mot de passe, encore une fois').fill('long-enough-password')
  await page.getByRole('button', { name: 'Créer mon compte' }).click()
  await expect(page).toHaveURL(/\/$/)

  await page.goto('/play/travel-airport-hotel/scene')
  await expect(page.getByText('Check-in à Séoul')).toBeVisible()
  // Plein écran : pas de navigation basse
  await expect(page.getByRole('navigation', { name: 'Navigation principale' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Jouer la scène' }).click()

  const said = page.getByRole('button', { name: "Je l'ai dit" })
  for (let line = 0; line < LEARNER_LINES; line++) {
    await expect(said).toBeVisible({ timeout: 20_000 })
    await said.click()
    await expect(said).toBeHidden()
  }

  await expect(page.getByRole('heading', { name: 'Bien joué !' })).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText('Scène « Check-in à Séoul » jouée')).toBeVisible()
  await expect(page.locator('.gain')).toContainText('+25 XP')

  // L'événement part au serveur
  await expect
    .poll(
      async () => {
        const response = await page.request.get('/api/events')
        const { events } = (await response.json()) as {
          events: { type: string; payload: Record<string, unknown> }[]
        }
        return events.filter((e) => e.type === 'scene_played').map((e) => e.payload)
      },
      { timeout: 20_000 },
    )
    .toEqual([{ themeId: 'travel-airport-hotel', dialogueId: 'seoul-check-in' }])
})
