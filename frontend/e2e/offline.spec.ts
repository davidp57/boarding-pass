// Audio d'un thème téléchargé, puis réseau coupé : le vrai service worker sert les fichiers depuis
// son cache. Les MP3 n'étant pas dans le dépôt, le test répond à leur place par du silence.
// Aucun son : Chromium muet, fichiers silencieux, synthèse vocale retirée.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { expect, test } from './fixtures'
import { createInvitation, register, theme, TRAVEL } from './support'

/** Fichier de chaque texte, pour l'accent d'un profil neuf. */
const VOICE = (
  JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../../content/audio-index.json'), 'utf8'),
  ) as { voices: Record<string, Record<string, string>> }
).voices['en-US']!

test.use({ serviceWorkers: 'allow' })

/** MP3 silencieux d'environ une demi-seconde : trames MPEG-2, 24 kHz, 48 kbit/s, mono, vides. */
function silence(): Buffer {
  const frame = Buffer.alloc(144)
  frame.set([0xff, 0xf3, 0x64, 0xc4])
  return Buffer.concat(Array.from({ length: 20 }, () => frame))
}

test('thème téléchargé, réseau coupé : l’audio de l’activité Mots vient du cache', async ({
  page,
  context,
  playwright,
  baseURL,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Playwright n’intercepte les requêtes d’un service worker que sous Chromium : le faux MP3 ' +
      'servi à la place des fichiers audio n’arriverait jamais. Le hors-ligne sous WebKit est ' +
      'couvert par `offline-play.spec.ts`',
  )
  test.setTimeout(120_000)
  let online = true
  let served = 0
  await context.route('**/audio/*.mp3', (route) => {
    if (!online) return route.abort('internetdisconnected')
    if (route.request().method() === 'GET') served += 1
    return route.fulfill({
      status: 200,
      contentType: 'audio/mpeg',
      headers: { 'Content-Length': String(silence().length) },
      body: route.request().method() === 'HEAD' ? '' : silence(),
    })
  })
  await page.addInitScript(() => {
    Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true })
  })
  await register(page, () => createInvitation(playwright.request, baseURL), 'offline')
  // Le service worker prend la main au chargement suivant
  await page.evaluate(async () => void (await navigator.serviceWorker.ready))

  await page.goto(`/themes/${TRAVEL}`)
  await page.getByRole('button', { name: 'Disponible hors ligne' }).click()
  await expect(page.getByText(/fichiers à télécharger pour le niveau A1/)).toContainText('Ko')
  expect(served).toBe(0)
  await page.getByRole('button', { name: 'Télécharger' }).click()
  await expect(page.getByRole('heading', { name: 'Audio disponible hors ligne' })).toBeVisible()
  expect(served).toBeGreaterThan(50)

  online = false
  await context.setOffline(true)
  await page.goto(`/play/${TRAVEL}/words`)
  await expect(page.getByRole('button', { name: 'La phrase' })).toBeVisible()

  // Tous les textes de l'activité ont leur fichier dans le cache
  const cached = await page.evaluate(async () => {
    const cache = await caches.open('audio')
    return (await cache.keys()).map((request) => new URL(request.url).pathname)
  })
  expect(cached.length).toBe(served)
  const texts = theme.words.slice(0, 5).flatMap((word) => [word.en, word.example.en])
  for (const text of texts) expect(cached, text).toContain(`/audio/${VOICE[text]}`)

  // Demandés comme le fait Safari : par morceaux
  const statuses = await page.evaluate(
    (urls) =>
      Promise.all(
        urls.map(async (url) => (await fetch(url, { headers: { Range: 'bytes=0-1' } })).status),
      ),
    cached,
  )
  expect(new Set(statuses)).toEqual(new Set([206]))

  // Et par le lecteur de l'app : chaque écoute démarre vraiment
  await page.evaluate(() => {
    const seen = window as unknown as { played: string[] }
    seen.played = []
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      this.addEventListener('playing', () => seen.played.push(new URL(this.src).pathname), {
        once: true,
      })
      return play.call(this)
    }
  })
  const played = () => page.evaluate(() => (window as unknown as { played: string[] }).played)
  await page.getByRole('button', { name: 'Écouter le mot', exact: true }).click()
  await expect.poll(async () => (await played()).length).toBe(1)
  await page.getByRole('button', { name: 'La phrase' }).click()
  await expect.poll(async () => (await played()).length).toBe(2)
  for (const url of await played()) expect(cached).toContain(url)
})
