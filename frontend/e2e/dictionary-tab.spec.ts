// Onglet « Dico » : la pastille des mots à revoir, l'exercice en plein cadre, le retour du navigateur,
// et cinq libellés qui tiennent sur le plus petit écran, texte agrandi compris.
// Aucun son : voir `fixtures.ts`, sons de l'app coupés ; le parcours n'appuie sur aucun haut-parleur.

import { randomUUID } from 'node:crypto'

import type { Page } from '@playwright/test'

import { expect, test } from './fixtures'
import { createInvitation, register } from './support'

test.use({ viewport: { width: 320, height: 568 } })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    for (const api of ['SpeechRecognition', 'webkitSpeechRecognition', 'MediaRecorder'])
      Object.defineProperty(window, api, { value: undefined, configurable: true })
  })
})

/** Mots du dictionnaire dits il y a un mois : tous sont à revoir. */
async function saidLastMonth(page: Page, ids: string[]) {
  const ts = new Date(Date.now() - 30 * 86_400_000).toISOString()
  const events = ids.map((id) => ({
    id: randomUUID(),
    ts,
    type: 'word_said',
    payload: { themeId: 'dictionary', wordId: `dico-${id}`, ok: true },
  }))
  expect((await page.request.post('/api/events', { data: { events } })).ok()).toBe(true)
}

test('pastille, exercice en plein cadre, et retour sans perdre les mots dits', async ({
  page,
  playwright,
  baseURL,
}) => {
  await register(page, () => createInvitation(playwright.request, baseURL), 'dico-tab')
  await saidLastMonth(page, ['people', 'eye'])
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: 'Navigation principale' })
  await nav.getByRole('link', { name: 'Dico : dictionnaire, 2 mots à revoir' }).click()
  await expect(page).toHaveURL(/\/dictionnaire$/)
  await expect(page.getByText('2 mots dits sur')).toBeVisible()

  // Recherche et carnet gardent la barre
  await page.getByLabel('Chercher un mot').fill('eye')
  await expect(nav).toBeVisible()
  await page.getByLabel('Chercher un mot').fill('')
  await page.getByRole('button', { name: 'Mon carnet (0)' }).click()
  await expect(nav).toBeVisible()
  await page.getByRole('button', { name: 'Tous les mots' }).click()

  // L'exercice la cache ; un mot dit reste dit après le retour du navigateur
  const start = page.getByRole('button', { name: 'Tirer 10 mots' })
  await start.click()
  await expect(nav).toHaveCount(0)
  // Un tirage mêle révisions et mots nouveaux : deux révisions au plus ici, donc le troisième compte
  for (let n = 0; n < 3; n++) {
    await page.getByRole('button', { name: "Je l'ai dit" }).click()
    await page.getByRole('button', { name: 'Mot suivant' }).click()
  }
  await page.goBack()
  await expect(page).toHaveURL(/\/dictionnaire$/)
  await expect(nav).toBeVisible()
  await expect(page.getByText(/^[345] mots dits sur/)).toBeVisible()

  // La croix ramène au même endroit ; un cran de plus en arrière quitte le dictionnaire
  await start.click()
  await page.getByRole('button', { name: "Quitter l'activité" }).click()
  await expect(page).toHaveURL(/\/dictionnaire$/)
  await expect(start).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/\/$/)

  // Une adresse d'exercice sans tirage ramène au choix
  await page.goto('/dictionnaire/exercice')
  await expect(page).toHaveURL(/\/dictionnaire$/)
  await expect(start).toBeVisible()
})

test('à 320 px, les libellés tiennent et rien ne passe sous la barre', async ({
  page,
  playwright,
  baseURL,
}) => {
  await register(page, () => createInvitation(playwright.request, baseURL), 'dico-small')
  await saidLastMonth(
    page,
    Array.from({ length: 120 }, (_, n) => `word-${n}`),
  )
  for (const size of ['100%', '200%']) {
    await page.goto('/dictionnaire')
    await page.evaluate((value) => (document.documentElement.style.fontSize = value), size)
    const nav = page.getByRole('navigation', { name: 'Navigation principale' })
    await expect(nav.locator('.badge')).toHaveText('99+')

    // Chaque libellé, pastille comprise, reste dans son onglet et sur une ligne
    const wrong = await nav.locator('.tab').evaluateAll((tabs) =>
      tabs.flatMap((tab) => {
        const box = tab.getBoundingClientRect()
        return [...tab.querySelectorAll<HTMLElement>('span:not(.sr-only)')]
          .filter((el) => {
            const range = document.createRange()
            range.selectNode(el.firstChild!) // sans la suite, masquée, du libellé
            const text = range.getBoundingClientRect()
            return text.left < box.left || text.right > box.right || text.top < 0
          })
          .map((el) => el.textContent)
      }),
    )
    expect(wrong, size).toEqual([])
    const page320 = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(page320, size).toBeLessThanOrEqual(320)

    const bar = (await nav.boundingBox())!
    const above = async (name: string | RegExp) => {
      const target = page.getByRole('button', { name })
      await target.click({ trial: true })
      const box = (await target.boundingBox())!
      expect(box.y + box.height, `${size}, ${String(name)}`).toBeLessThanOrEqual(bar.y)
    }
    await above('Tirer 10 mots')

    // Le dernier résultat d'une recherche, une fois la page défilée jusqu'en bas
    await page.getByLabel('Chercher un mot').fill('a')
    const last = page.getByRole('list', { name: 'Mots trouvés' }).getByRole('button').last()
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
    const box = (await last.boundingBox())!
    expect(box.y + box.height, size).toBeLessThanOrEqual(bar.y)
  }
})
