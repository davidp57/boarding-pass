// Hors ligne de bout en bout, avec le vrai service worker : l'app s'ouvre réseau coupé, une
// activité se joue, ses événements attendent sur l'appareil, puis arrivent au serveur quand le
// réseau revient. Le serveur est interrogé par une seconde session, qui n'est jamais coupée.
// Aucun son : voir `fixtures.ts` ; voix du navigateur retirée, sons de l'app coupés dans le profil.

import { expect, test } from './fixtures'
import { createInvitation, playUntil, register, TRAVEL } from './support'

test.use({ serviceWorkers: 'allow' })

interface ServerEvent {
  id: string
  type: string
}

test('réseau coupé : l’activité se joue, puis ses événements arrivent au serveur', async ({
  page,
  context,
  playwright,
  baseURL,
}, testInfo) => {
  test.setTimeout(120_000)
  // Ni reconnaissance ni enregistreur : « Je l'ai dit », le seul chemin qui vaut sans réseau
  await page.addInitScript(() => {
    const apis = [
      'SpeechRecognition',
      'webkitSpeechRecognition',
      'speechSynthesis',
      'MediaRecorder',
    ]
    for (const api of apis)
      Object.defineProperty(window, api, { value: undefined, configurable: true })
  })
  // Un compte par passage, pour rejouer le parcours avec `--repeat-each`
  const username = `offline-play-${testInfo.repeatEachIndex}-${testInfo.retry}`
  await register(page, () => createInvitation(playwright.request, baseURL), username)

  // Une session à part pour lire le serveur
  const server = await playwright.request.newContext({
    baseURL,
    storageState: await context.storageState(),
  })
  const stored = async (): Promise<ServerEvent[]> =>
    ((await (await server.get('/api/events')).json()) as { events: ServerEvent[] }).events

  // L'app ouverte, son service worker aux commandes
  await page.goto('/')
  await page.evaluate(async () => void (await navigator.serviceWorker.ready))
  await page.reload()
  await expect(page.getByRole('link', { name: 'Lancer une séance' })).toBeVisible()
  expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)

  await context.setOffline(true)
  const reachable = () =>
    page.evaluate(() =>
      fetch('/api/health').then(
        () => true,
        () => false,
      ),
    )
  expect(await reachable()).toBe(false)

  // L'activité Mots, ouverte réseau coupé : la page vient du service worker
  await page.goto(`/play/${TRAVEL}/words`)
  const end = page.getByRole('heading', { name: 'Bien joué !' })
  await playUntil(page, 'said', () => end.isVisible())

  // Fermée puis rouverte, toujours hors ligne : rien ne s'est perdu, et rien n'est parti
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Lancer une séance' })).toBeVisible()
  expect(await stored()).toEqual([])

  await context.setOffline(false)
  expect(await reachable()).toBe(true)
  await expect
    .poll(async () => (await stored()).filter((e) => e.type === 'word_said').length, {
      timeout: 20_000,
    })
    .toBe(5)
  expect(new Set((await stored()).map((e) => e.id)).size).toBe((await stored()).length)
  await server.dispose()
})
