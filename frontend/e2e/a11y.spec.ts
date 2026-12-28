// Accessibilité des écrans principaux, en clair et en sombre, contrôlée par axe : une violation
// « sérieuse » ou « critique » fait échouer le parcours.
// Aucun son : voir `fixtures.ts` ; synthèse vocale retirée, sons de l'app coupés dans le profil.

import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'

import { expect, test } from './fixtures'
import { createInvitation, embark, register, TRAVEL } from './support'

/** Aucune violation grave sur l'écran affiché ; le message nomme la règle et les éléments. */
async function audit(page: Page, screen: string): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).analyze()
  const serious = violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => ({
      rule: v.id,
      elements: v.nodes.map((n) => `${n.target.join(' ')} — ${n.failureSummary}`),
    }))
  expect.soft(serious, screen).toEqual([])
}

/** La page des réglages et ses sous-pages, avec leur titre. */
const SETTINGS = [
  ['/reglages', 'Réglages'],
  ['/reglages/toi', 'Toi'],
  ['/reglages/voix', 'Voix et micro'],
  ['/reglages/affichage', 'Affichage et sons'],
  ['/reglages/recompenses', 'Récompenses réelles'],
  ['/reglages/compte', "Mon compte et l'app"],
]

for (const colorScheme of ['light', 'dark'] as const) {
  test(`écrans principaux sans violation grave, en ${colorScheme === 'light' ? 'clair' : 'sombre'}`, async ({
    page,
    playwright,
    baseURL,
  }, testInfo) => {
    test.setTimeout(120_000)
    // Sans animation : un texte à moitié apparu fausserait la mesure du contraste
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await page.addInitScript(() => {
      Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true })
    })

    await page.goto('/connexion')
    await expect(page.getByRole('button', { name: 'Me connecter' })).toBeVisible()
    await audit(page, 'connexion')

    // Un compte par passage : une nouvelle tentative ne retombe pas sur un identifiant pris
    const username = `axe-${colorScheme}-${testInfo.repeatEachIndex}-${testInfo.retry}`
    await register(page, () => createInvitation(playwright.request, baseURL), username)
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Hello/)
    await expect(page.getByRole('link', { name: 'Lancer une séance' })).toBeVisible()
    await audit(page, 'accueil')

    await page.goto(`/themes/${TRAVEL}`)
    await expect(page.getByRole('button', { name: 'Disponible hors ligne' })).toBeVisible()
    await audit(page, 'page d’un thème')

    await page.goto('/dictionnaire')
    await expect(page.getByRole('button', { name: 'Disponible hors ligne' })).toBeVisible()
    await audit(page, 'dictionnaire')

    await page.goto('/session')
    await expect(page.getByRole('button', { name: 'Embarquer' })).toBeVisible()
    await audit(page, 'programme de la séance')
    await embark(page)
    await expect(page.getByRole('button', { name: 'La phrase' })).toBeVisible()
    await audit(page, 'séance en cours')

    for (const [url, title] of SETTINGS) {
      await page.goto(url!)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title!)
      await page.waitForLoadState('networkidle')
      await audit(page, url!)
    }
  })
}
