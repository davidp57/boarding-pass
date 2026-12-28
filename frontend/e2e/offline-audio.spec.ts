// Audio hors ligne : ce qui manque sur l'appareil se dit tout de suite, ce qui est téléchargé se lit.
// La synthèse vocale est un double qui ne dit rien et ne signale rien, comme sur l'iPhone où le
// silence a été constaté.
// Aucun son : voir `fixtures.ts`, fichiers silencieux, sons de l'app coupés dans le profil.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import type { Page } from '@playwright/test'

import { expect, test } from './fixtures'
import { createInvitation, register, silentMp3, TRAVEL } from './support'

test.use({ serviceWorkers: 'allow' })

const content = (name: string) =>
  JSON.parse(readFileSync(resolve(import.meta.dirname, '../../content', name), 'utf8')) as unknown
const { words } = content('vocabulary.json') as {
  words: { en: string; example: { en: string } }[]
}
const indexes = ['audio-index.json', 'audio-index-vocabulary.json'].map(
  (name) => (content(name) as { voices: Record<string, Record<string, string>> }).voices['en-US']!,
)
/** Fichiers des mots et des phrases du dictionnaire, pour la voix d'un profil neuf. */
const FILES = new Set(
  words
    .flatMap((word) => [word.en, word.example.en])
    .map((text) => `/audio/${indexes.map((files) => files[text]).find(Boolean)}`),
)

/** Une synthèse qui ne parle pas, et ne le dit pas. */
async function muteSynthesis(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const set = (name: string, value: unknown) =>
      Object.defineProperty(window, name, { value, configurable: true })
    set('speechSynthesis', {
      getVoices: () => [{ lang: 'en-US', name: 'muette', default: true }],
      speak() {},
      cancel() {},
      addEventListener() {},
      removeEventListener() {},
    })
    set(
      'SpeechSynthesisUtterance',
      class {
        constructor(readonly text: string) {}
      },
    )
  })
}

/** Le service worker aux commandes, l'app s'ouvre sans réseau. */
async function installed(page: Page): Promise<void> {
  await page.goto('/')
  await page.evaluate(async () => void (await navigator.serviceWorker.ready))
}

const MISSING = "Cet audio n'est pas sur ton téléphone."
const toast = (page: Page) => page.getByRole('status').getByRole('button', { name: MISSING })

test('réseau coupé, audio jamais téléchargé : le message vient tout de suite', async ({
  page,
  context,
  playwright,
  baseURL,
}) => {
  test.setTimeout(90_000)
  await muteSynthesis(page)
  await register(page, () => createInvitation(playwright.request, baseURL), 'no-audio')
  await installed(page)
  await context.setOffline(true)

  // Un bouton : le message à chaque appui, un seul à la fois
  await page.goto(`/play/${TRAVEL}/words`)
  const listen = page.getByRole('button', { name: 'Écouter le mot', exact: true })
  await listen.click()
  await expect(toast(page)).toContainText('depuis la page du thème', { timeout: 3_000 })
  await expect(listen).not.toHaveClass(/playing/)
  await listen.click()
  await expect(listen).not.toHaveClass(/playing/)
  await expect(toast(page)).toHaveCount(1)

  // Une lecture lancée par l'app : le message une fois, et le mot s'écrit pour que l'on puisse jouer
  await page.goto(`/play/${TRAVEL}/quiz`)
  await expect(toast(page)).toBeVisible()
  await expect(page.locator('.prompt .reveal')).toBeVisible()
  await toast(page).click()
  await expect(toast(page)).toHaveCount(0)
  await page.locator('.option').first().click()
  await page.getByRole('button', { name: 'Suivant' }).click()
  await expect(page.getByText('Lis le mot, puis choisis le sens')).toBeVisible()
  await expect(toast(page)).toHaveCount(0)

  // Dans le dictionnaire, le message renvoie au dictionnaire
  await page.goto('/dictionnaire')
  await page.getByRole('button', { name: 'Tirer 10 mots' }).click()
  await page.getByRole('button', { name: 'La phrase' }).click()
  await expect(toast(page)).toContainText('depuis le dictionnaire', { timeout: 3_000 })
})

test('dictionnaire téléchargé, en deux fois : tout se lit réseau coupé', async ({
  page,
  context,
  playwright,
  baseURL,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Playwright n’intercepte les requêtes d’un service worker que sous Chromium (voir `offline.spec.ts`)',
  )
  test.setTimeout(180_000)
  const body = silentMp3()
  let served = 0
  let online = true
  await context.route('**/audio/*.mp3', async (route) => {
    if (!online) return route.abort('internetdisconnected')
    const head = route.request().method() === 'HEAD'
    if (!head) served += 1
    await route.fulfill({
      contentType: 'audio/mpeg',
      headers: { 'Content-Length': String(body.length) },
      body: head ? '' : body,
    })
  })
  await muteSynthesis(page)
  await register(page, () => createInvitation(playwright.request, baseURL), 'dico-audio')
  await installed(page)

  await page.goto('/dictionnaire')
  await page.getByRole('button', { name: 'Disponible hors ligne' }).click()
  await expect(page.getByText(`${FILES.size} fichiers à télécharger`)).toContainText('environ')
  await page.getByRole('button', { name: 'Télécharger' }).click()
  await expect.poll(() => served).toBeGreaterThan(100)
  // Une recherche ne coupe pas le téléchargement
  await page.getByLabel('Chercher un mot').fill('eye')
  const before = served
  await expect.poll(() => served).toBeGreaterThan(before + 50)
  await page.getByLabel('Chercher un mot').fill('')
  await page.getByRole('button', { name: 'Annuler' }).click()
  await expect(page.getByText(/^Il te manque \d+ fichiers sur 2000/)).toBeVisible()

  await page.getByRole('button', { name: 'Disponible hors ligne' }).click()
  await page.getByRole('button', { name: 'Télécharger' }).click()
  await expect(page.getByRole('heading', { name: 'Audio disponible hors ligne' })).toBeVisible({
    timeout: 120_000,
  })

  const cached = await page.evaluate(async () => {
    const cache = await caches.open('audio')
    return (await cache.keys()).map((request) => new URL(request.url).pathname)
  })
  expect(cached.length).toBe(FILES.size)
  expect(cached.filter((path) => !FILES.has(path))).toEqual([])

  online = false
  await context.setOffline(true)
  await page.goto('/dictionnaire')
  await page.getByRole('button', { name: 'Tirer 10 mots' }).click()
  await page.evaluate(() => {
    const seen = window as unknown as { played: number }
    seen.played = 0
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      this.addEventListener('playing', () => (seen.played += 1), { once: true })
      return play.call(this)
    }
  })
  const played = () => page.evaluate(() => (window as unknown as { played: number }).played)
  await page.getByRole('button', { name: 'Écouter le mot', exact: true }).click()
  await expect.poll(played).toBe(1)
  await page.getByRole('button', { name: 'La phrase' }).click()
  await expect.poll(played).toBe(2)
  await expect(toast(page)).toHaveCount(0)
})
