// Ce que la CSP pourrait casser sans qu'aucun test unitaire le voie : le service worker, le micro,
// la réécoute (`blob:`), les confettis (worker en `blob:`), l'export de la progression ; et ce que
// la Permissions-Policy pourrait fermer : l'écran gardé allumé. L'audio hors ligne et la reprise d'une
// séance ont leur parcours, qui échoue lui aussi au premier refus.
// Aucun son : Chromium muet, micro factice, synthèse vocale retirée, sons de l'app coupés.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { E2E_ADMIN } from '../playwright.config'
import { expect, test } from './fixtures'

test.skip(
  ({ browserName }) => browserName !== 'chromium',
  'Micro et caméra factices et permission `screen-wake-lock` n’existent que sous Chromium ; ' +
    'les autres parcours contrôlent la CSP sous WebKit aussi',
)
test.use({
  serviceWorkers: 'allow',
  permissions: ['microphone', 'screen-wake-lock'],
  launchOptions: {
    args: ['--mute-audio', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
})

const theme = JSON.parse(
  readFileSync(
    resolve(import.meta.dirname, '../../content/themes/travel-airport-hotel.json'),
    'utf8',
  ),
) as { levels: { beginner: { words: { en: string; example: { en: string } }[] } } }
const PHRASES = theme.levels.beginner.words.flatMap((w) => [w.en, w.example.en])

test('micro, réécoute, écran allumé, confettis et hors-ligne passent les en-têtes', async ({
  page,
  context,
  cspViolations,
}) => {
  await context.addInitScript(() => {
    for (const api of ['SpeechRecognition', 'webkitSpeechRecognition', 'speechSynthesis'])
      Object.defineProperty(window, api, { value: undefined, configurable: true })
    // Adresses vraiment lues par un élément <audio>
    const w = window as unknown as { played: string[]; wakeLocks: string[] }
    w.played = []
    // Réponse du navigateur à chaque demande de verrou d'écran
    w.wakeLocks = []
    const request = navigator.wakeLock.request.bind(navigator.wakeLock)
    navigator.wakeLock.request = (type) => {
      const lock = request(type)
      lock.then(
        () => w.wakeLocks.push('accordé'),
        (error: Error) => w.wakeLocks.push(String(error)),
      )
      return lock
    }
    document.addEventListener('DOMContentLoaded', () => {
      const play = HTMLMediaElement.prototype.play
      HTMLMediaElement.prototype.play = function () {
        this.addEventListener('playing', () => w.played.push(this.src), { once: true })
        return play.call(this)
      }
    })
  })
  // Le serveur de test n'a pas de modèle Whisper : il « entend » toutes les phrases du thème
  let recording = 0
  await context.route('**/api/asr', (route) => {
    recording = route.request().postDataBuffer()?.length ?? 0
    return route.fulfill({ json: { alternatives: PHRASES } })
  })

  // Un compte à part, admin pour ouvrir la vitrine : le journal de l'autre sert à d'autres parcours
  expect((await page.request.post('/api/auth/login', { data: E2E_ADMIN })).ok()).toBe(true)
  const invitation = await page.request.post('/api/admin/invitations', { data: { role: 'admin' } })
  const { token } = (await invitation.json()) as { token: string }
  const registered = await page.request.post('/api/auth/register', {
    data: { token, username: 'csp-admin', password: 'long-enough-password' },
  })
  expect(registered.status()).toBe(201)
  const profile = (await (await page.request.get('/api/profile')).json()) as object
  const saved = await page.request.put('/api/profile', {
    data: { ...profile, soundsEnabled: false, updatedAt: new Date().toISOString() },
  })
  expect(saved.ok()).toBe(true)

  // Le service worker s'installe, puis sert la page avec la CSP mise en cache avec elle
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
  const reloaded = await page.reload()
  expect(reloaded!.fromServiceWorker()).toBe(true)
  expect(reloaded!.headers()['content-security-policy']).toContain("default-src 'self'")

  // Micro et réécoute
  await page.goto('/play/travel-airport-hotel/words')
  const mic = page.getByRole('button', { name: 'Parler dans le micro' })
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { wakeLocks: string[] }).wakeLocks))
    .toContain('accordé')
  await mic.click()
  await expect(page.locator('.mic-zone[data-capture="on"]')).toBeVisible()
  await page.waitForTimeout(700)
  await page.locator('.mic').click()
  await page.getByRole('button', { name: 'Moi' }).click()
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { played: string[] }).played))
    .toContainEqual(expect.stringMatching(/^blob:/))
  expect(recording).toBeGreaterThan(0)

  // Place occupée, lue par l'API de stockage
  await page.goto('/reglages/compte')
  await expect(page.getByText(/Place occupée sur cet appareil/)).toContainText(/\d+.(Ko|Mo)/)

  // Confettis
  await page.goto('/vitrine')
  const worker = page.waitForEvent('worker')
  await page.getByRole('button', { name: 'Confettis' }).click()
  expect((await worker).url()).toMatch(/^blob:/)

  // Export de la progression
  await page.goto('/progres')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: /export/i }).click()
  expect((await download).suggestedFilename()).toMatch(/^boarding-pass-progression-/)

  // Le contrôle voit bien un refus : une image d'un autre site, un script en ligne
  expect(cspViolations).toEqual([])
  await page.evaluate(() => {
    new Image().src = 'https://autre.example.org/x.png'
    document.head.append(Object.assign(document.createElement('script'), { text: '1' }))
  })
  await expect.poll(() => cspViolations.length).toBe(2)
  cspViolations.length = 0
})
