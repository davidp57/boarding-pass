// « Je donne ma langue au chat » : le quiz inversé et le dialogue à trous se finissent sans connaître
// une seule réponse, à 320 px de large et à 200 % de taille de texte compris.
// Aucun son : voir `fixtures.ts` ; synthèse vocale retirée, sons de l'app coupés dans le profil.
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'

import { expect, test } from './fixtures'
import { createInvitation, register, TRAVEL } from './support'

const GIVE_UP = 'Je donne ma langue au chat'

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => {
    for (const api of ['speechSynthesis', 'SpeechRecognition', 'webkitSpeechRecognition'])
      Object.defineProperty(window, api, { value: undefined, configurable: true })
    Object.defineProperty(window, 'MediaRecorder', { value: undefined, configurable: true })
  })
})

async function audit(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).analyze()
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  expect.soft(serious.map((v) => [v.id, v.nodes.map((n) => n.target.join(' '))])).toEqual([])
}

test('quiz inversé : la réponse, zéro point, puis les mots ratés à revoir', async ({
  page,
  playwright,
  baseURL,
}) => {
  await register(page, () => createInvitation(playwright.request, baseURL), 'give-up-quiz')
  await page.goto(`/play/${TRAVEL}/quiz-reverse`)
  const giveUp = page.getByRole('button', { name: GIVE_UP })
  for (let n = 1; n <= 5; n++) {
    await giveUp.click()
    await expect(page.getByText('Ce mot part dans tes révisions.', { exact: true })).toBeVisible()
    if (n === 1) await audit(page)
    await page.getByRole('button', { name: n === 5 ? 'Terminer' : 'Suivant' }).click()
  }
  await expect(page.getByText('0 bonne réponse sur 5')).toBeVisible()
  await page.getByRole('link', { name: 'Revoir les mots ratés' }).click()
  await expect(page.getByText(/^Mot · 1 sur 5/)).toBeVisible()

  // Le serveur garde l'abandon : un autre appareil verra les mêmes révisions
  await expect
    .poll(async () => {
      const response = await page.request.get('/api/events')
      const { events } = (await response.json()) as {
        events: { type: string; payload: { givenUp?: boolean } }[]
      }
      return events.filter((e) => e.type === 'quiz_answered' && e.payload.givenUp).length
    })
    .toBe(5)
  await page.goto(`/play/${TRAVEL}/words?review=1`)
  await expect(page.getByText(/^Révision · 1 sur 5/)).toBeVisible()
})

test('dialogue à trous : les réponses, la relecture, et un dialogue qui reste à faire', async ({
  page,
  playwright,
  baseURL,
}) => {
  await register(page, () => createInvitation(playwright.request, baseURL), 'give-up-gaps')
  await page.goto(`/play/${TRAVEL}/gaps`)
  await page.getByRole('button', { name: GIVE_UP }).click()
  await audit(page)
  await page.getByRole('button', { name: 'Relire mes répliques' }).click()
  const end = page.getByRole('heading', { name: 'À retenter' })
  const said = page.getByRole('button', { name: "Je l'ai dit" })
  for (;;) {
    await expect(end.or(said)).toBeVisible()
    if (await end.isVisible()) break
    await said.click()
    await page.getByRole('button', { name: /^(Réplique suivante|Terminer)$/ }).click()
  }
  await expect(page.getByText('ce dialogue reste à faire')).toBeVisible()
})

test('à 200 % et 320 px, le bouton tient dans l’écran et s’atteint', async ({
  page,
  playwright,
  baseURL,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await register(page, () => createInvitation(playwright.request, baseURL), 'give-up-big')
  for (const activity of ['quiz-reverse', 'gaps', 'chain']) {
    await page.goto(`/play/${TRAVEL}/${activity}`)
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    const button = page.getByRole('button', { name: GIVE_UP })
    await button.click({ trial: true })
    const box = (await button.boundingBox())!
    expect(box.x, activity).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width, activity).toBeLessThanOrEqual(320)
  }
})
