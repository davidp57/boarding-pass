// Nouvelle version de l'app, avec le vrai service worker : elle s'annonce sur l'accueil, et
// seulement là ; « Mettre à jour » l'installe sans rien perdre.
// Un relais local se place devant le serveur et ajoute une ligne à `sw.js`, qui change à la demande :
// pour le navigateur, c'est une nouvelle version. `page.route` ne voit pas ce fichier sous WebKit.
// Aucun son : voir `fixtures.ts` ; synthèse vocale retirée, sons de l'app coupés dans le profil.

import { createServer, request as forward } from 'node:http'
import type { AddressInfo } from 'node:net'

import type { Page } from '@playwright/test'

import { expect, test as base } from './fixtures'
import { createInvitation, register } from './support'

/** Ce que sert le relais. */
const served = { version: 1, events: true }

const test = base.extend({
  baseURL: async ({ baseURL }, use) => {
    Object.assign(served, { version: 1, events: true })
    const { hostname, port } = new URL(baseURL!)
    const relay = createServer((req, res) => {
      const { url: path, method, headers } = req
      if (!served.events && path!.startsWith('/api/events')) return void res.writeHead(503).end()
      // `Host` reste celui du relais, l'origine de la page : sinon le serveur refuse les envois
      const upstream = forward({ hostname, port, path, method, headers }, (answer) => {
        if (path !== '/sw.js') {
          res.writeHead(answer.statusCode!, answer.headers)
          answer.pipe(res)
          return
        }
        res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-cache' })
        answer.on('data', (chunk) => res.write(chunk))
        answer.on('end', () =>
          res.end(
            `\nself.addEventListener('message', (e) => {` +
              ` if (e.data === 'version') e.ports[0].postMessage(${served.version}) })\n`,
          ),
        )
      })
      upstream.on('error', () => res.destroy())
      req.pipe(upstream)
    })
    await new Promise<void>((resolve) => relay.listen(0, '127.0.0.1', resolve))
    await use(`http://127.0.0.1:${(relay.address() as AddressInfo).port}`)
    relay.closeAllConnections()
    await new Promise((resolve) => relay.close(resolve))
  },
})

test.use({ serviceWorkers: 'allow' })
test.beforeEach(({ page }) => prepare(page))

/** Page sans voix, dont l'horloge avance à la demande. */
async function prepare(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true })
  })
  await page.clock.install()
}

const sheet = (page: Page) => page.getByRole('dialog', { name: 'Une nouvelle version est prête' })
const start = (page: Page) => page.getByRole('link', { name: 'Lancer une séance' })
const controlled = (page: Page) => page.evaluate(() => Boolean(navigator.serviceWorker.controller))

/** Version du service worker actif. */
const activeVersion = (page: Page) =>
  page.evaluate(async () => {
    const { active } = await navigator.serviceWorker.ready
    const channel = new MessageChannel()
    const answer = new Promise<number>((resolve) => {
      channel.port1.onmessage = (event) => resolve(event.data as number)
    })
    active!.postMessage('version', [channel.port2])
    return answer
  })

/** Une nouvelle version sort ; l'app la cherche au retour au premier plan, six minutes plus tard. */
async function release(page: Page): Promise<void> {
  served.version = 2
  await page.clock.fastForward('06:00')
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
}

/** La nouvelle version est installée et attend. */
const waiting = (page: Page) =>
  expect
    .poll(
      () =>
        page.evaluate(async () => {
          const registration = await navigator.serviceWorker.getRegistration()
          return Boolean(registration?.waiting)
        }),
      { timeout: 30_000 },
    )
    .toBe(true)

/** L'accueil d'un compte neuf, tenu par le service worker. */
async function openHome(page: Page, invite: () => Promise<string>, name: string): Promise<void> {
  await register(page, invite, name)
  await page.evaluate(async () => void (await navigator.serviceWorker.ready))
  await page.goto('/')
  await expect(start(page)).toBeVisible()
  expect(await controlled(page)).toBe(true)
  expect(await activeVersion(page)).toBe(1)
}

/** Touche « Mettre à jour » et attend l'app rechargée, à la nouvelle version. */
async function update(page: Page): Promise<void> {
  const reloaded = page.waitForEvent('load', { timeout: 30_000 })
  await sheet(page).getByRole('button', { name: 'Mettre à jour' }).click()
  await reloaded
  await expect(start(page)).toBeVisible()
  expect(await activeVersion(page)).toBe(2)
  expect(await controlled(page)).toBe(true)
  await expect(sheet(page)).toBeHidden()
}

test('arrivée pendant une séance, elle s’annonce à l’accueil et ne perd rien', async ({
  page,
  playwright,
  baseURL,
}, testInfo) => {
  test.setTimeout(120_000)
  const username = `update-${testInfo.repeatEachIndex}-${testInfo.retry}`
  await openHome(page, () => createInvitation(playwright.request, baseURL), username)

  // Le serveur ne prend plus les actions : elles attendent sur l'appareil
  served.events = false
  await page.goto('/session')
  await page.getByRole('switch', { name: /Je ne peux pas parler/ }).click()
  await page.getByRole('button', { name: 'Embarquer' }).click()
  await page.getByRole('button', { name: "Je l'ai dit" }).click()
  await release(page)
  await waiting(page)
  // La page a eu le temps de l'apprendre, et la séance continue
  await page.waitForTimeout(500)
  await expect(sheet(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Quitter la séance' }).click()
  await page.getByRole('button', { name: 'Mettre en pause' }).click()

  await expect(sheet(page)).toBeVisible()
  await update(page)
  await expect(page.getByRole('link', { name: 'Reprendre ma séance' })).toBeVisible()

  // L'action faite avant la mise à jour part après
  const said = async () => {
    const answer = await page.request.get('/api/events')
    if (!answer.ok()) return -1
    const { events } = (await answer.json()) as { events: { type: string }[] }
    return events.filter((event) => event.type === 'word_said').length
  }
  served.events = true
  expect(await said()).toBe(0)
  await page.reload()
  await expect.poll(said, { timeout: 20_000 }).toBe(1)
})

test('« Plus tard » la fait taire jusqu’à la prochaine ouverture', async ({
  page,
  playwright,
  baseURL,
}, testInfo) => {
  test.setTimeout(90_000)
  const username = `later-${testInfo.repeatEachIndex}-${testInfo.retry}`
  await openHome(page, () => createInvitation(playwright.request, baseURL), username)
  await release(page)
  await expect(sheet(page)).toBeVisible({ timeout: 30_000 })
  await sheet(page).getByRole('button', { name: 'Plus tard' }).click()
  await expect(sheet(page)).toBeHidden()

  // Sans rechargement : réglages, où le bouton reste, puis retour
  await page.getByRole('link', { name: 'Réglages' }).click()
  await page.getByRole('link', { name: /Mon compte et l'app/ }).click()
  await expect(page.getByRole('button', { name: 'Mettre à jour maintenant' })).toBeVisible()
  await page.goBack()
  await page.goBack()
  await expect(start(page)).toBeVisible()
  await page.waitForTimeout(500)
  await expect(sheet(page)).toBeHidden()

  // Nouvelle ouverture de l'app, l'ancienne version toujours en place
  await page.reload()
  await expect(sheet(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(sheet(page)).toBeHidden()
  expect(await activeVersion(page)).toBe(1)
})

test('dès le premier lancement, que le service worker ne tient pas encore', async ({
  page,
  browser,
  context,
  playwright,
  baseURL,
}, testInfo) => {
  test.setTimeout(90_000)
  const username = `first-${testInfo.repeatEachIndex}-${testInfo.retry}`
  await register(page, () => createInvitation(playwright.request, baseURL), username)
  // Un appareil neuf, déjà connecté : seuls les cookies le suivent
  const { cookies } = await context.storageState()
  const device = await browser.newContext({ storageState: { cookies, origins: [] } })
  const fresh = await device.newPage()
  await prepare(fresh)
  await fresh.goto('/')
  await expect(start(fresh)).toBeVisible()
  expect(await activeVersion(fresh)).toBe(1)
  expect(await controlled(fresh)).toBe(false)
  await release(fresh)
  await expect(sheet(fresh)).toBeVisible({ timeout: 30_000 })
  await update(fresh)
  await device.close()
})
