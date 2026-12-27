// Contenu découpé par thème (TEC-024) : hors ligne, chaque thème s'ouvre, même jamais ouvert ; et un
// morceau que le serveur n'a plus, après une mise à jour, ne laisse ni écran vide ni bouton mort.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import type { Page } from '@playwright/test'

import { expect, test } from './fixtures'
import { createInvitation, register, TRAVEL } from './support'

const THEMES = resolve(import.meta.dirname, '../../content/themes')
const themes = readdirSync(THEMES).map(
  (name) =>
    JSON.parse(readFileSync(resolve(THEMES, name), 'utf8')) as {
      id: string
      title: string
      levels: { beginner: { dialogues: { title: string }[] } }
    },
)

test.use({ launchOptions: { args: ['--mute-audio'] } })
test.beforeEach(({ page }) =>
  page.addInitScript(() => {
    Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true })
  }),
)

test.describe('hors ligne', () => {
  test.use({ serviceWorkers: 'allow' })

  test('les treize thèmes s’ouvrent sans réseau, sans avoir été ouverts avant', async ({
    page,
    context,
    playwright,
    baseURL,
  }) => {
    test.setTimeout(90_000)
    await register(page, () => createInvitation(playwright.request, baseURL), 'chunks-offline')
    // `ready` : tout le précache est rangé
    await page.evaluate(async () => void (await navigator.serviceWorker.ready))
    await context.setOffline(true)
    expect(themes).toHaveLength(13)
    for (const { id, title, levels } of themes) {
      await page.goto(`/themes/${id}`)
      const place = title.split(':')[0]!.trim()
      await expect(page.getByRole('heading', { level: 1, name: place })).toBeVisible()
      // Un titre de dialogue n'est que dans le contenu du thème, pas dans le sommaire
      await expect(page.getByText(levels.beginner.dialogues[0]!.title).first()).toBeVisible()
    }
  })
})

test.describe('app ouverte pendant une mise à jour du serveur', () => {
  // Chaque app ouverte pendant une mise à jour en enverrait : le journal du serveur n'en veut pas
  const reports: string[] = []
  test.beforeEach(({ page }) => {
    reports.length = 0
    page.on('request', (request) => {
      if (request.url().endsWith('/api/client-errors')) reports.push(request.postData() ?? '')
    })
  })
  test.afterEach(() => expect(reports, 'erreurs envoyées au serveur').toEqual([]))

  /** Le serveur n'a plus ce morceau : il répond la page de l'app, comme `backend/main.py`. */
  async function lose(page: Page, chunk: string): Promise<() => Promise<void>> {
    const url = new RegExp(`/assets/${chunk}-[^/]+\\.js$`)
    await page.route(url, (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html>' }),
    )
    return () => page.unroute(url)
  }

  test('contenu d’un thème : l’écran le dit, et « Réessayer » recharge la page', async ({
    page,
    playwright,
    baseURL,
  }) => {
    await register(page, () => createInvitation(playwright.request, baseURL), 'chunks-theme')
    await page.goto('/themes')
    const restore = await lose(page, TRAVEL)
    await page.locator(`a[href="/themes/${TRAVEL}"]`).click()
    await expect(page.getByRole('alert')).toContainText('n’a pas pu se charger')
    await restore()
    await page.getByRole('button', { name: 'Réessayer' }).click()
    await expect(page.getByRole('heading', { name: 'Activités' })).toBeVisible()
  })

  test('écran : la page s’ouvre à neuf sur l’écran demandé', async ({
    page,
    playwright,
    baseURL,
  }) => {
    await register(page, () => createInvitation(playwright.request, baseURL), 'chunks-screen')
    await page.goto('/themes')
    const restore = await lose(page, 'ProgressView')
    page.once('framenavigated', () => void restore())
    await page.getByRole('link', { name: 'Progrès' }).click()
    await expect(page).toHaveURL(/\/progres$/)
    await expect(page.getByRole('heading', { name: 'Passeport' })).toBeVisible()
  })
})
