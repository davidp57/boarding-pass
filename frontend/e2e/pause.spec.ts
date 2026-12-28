// Séance mise en pause, coupée par un rechargement, puis reprise ; séance sans micro.
// Aucun son : voir `fixtures.ts`, synthèse vocale retirée, sons de l'app coupés dans le profil.

import type { Page } from '@playwright/test'

import { expect, test } from './fixtures'
import { createInvitation, embark, playUntil, register } from './support'

/** Chaque accès au micro se compte ; il réussirait si l'app le demandait. */
async function watchMic(page: Page): Promise<() => Promise<number>> {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true })
    const counter = window as unknown as { micCalls: number }
    counter.micCalls = 0
    const count = () => {
      counter.micCalls += 1
    }
    navigator.mediaDevices.getUserMedia = () => {
      count()
      return Promise.resolve(new MediaStream())
    }
    class CountingRecognition extends EventTarget {
      start = count
      stop() {}
      abort() {}
    }
    for (const name of ['SpeechRecognition', 'webkitSpeechRecognition'])
      Object.defineProperty(window, name, { value: CountingRecognition, configurable: true })
  })
  return () => page.evaluate(() => (window as unknown as { micCalls: number }).micCalls)
}

const progress = (page: Page) =>
  page.getByRole('progressbar', { name: 'Progression de la séance' }).getAttribute('aria-valuetext')
const atStep = (page: Page, step: number) => async () =>
  ((await progress(page)) ?? '').startsWith(`Étape ${step} `)

test('pause, reprise à la quatrième étape, rechargement, puis bilan, sans toucher au micro', async ({
  page,
  playwright,
  baseURL,
}) => {
  test.setTimeout(180_000)
  const micCalls = await watchMic(page)
  await register(page, () => createInvitation(playwright.request, baseURL), 'pause')

  await page.goto('/session')
  await page.getByRole('switch', { name: /Je ne peux pas parler/ }).click()
  await page.getByRole('button', { name: 'Embarquer' }).click()
  await playUntil(page, 'said', atStep(page, 4))
  expect(await micCalls()).toBe(0)

  await page.getByRole('button', { name: 'Quitter la séance' }).click()
  await page.getByRole('button', { name: 'Mettre en pause' }).click()
  await expect(page).toHaveURL(/\/$/)
  await page.getByRole('link', { name: 'Reprendre ma séance' }).click()
  await expect.poll(() => progress(page)).toMatch(/^Étape 4 /)

  // Coupée net : l'accueil la propose encore, et une nouvelle séance ne la remplace pas sans demander
  await page.reload()
  await page.goto('/')
  await page.getByRole('link', { name: 'Lancer une séance' }).click()
  await page.getByRole('button', { name: 'Embarquer' }).click()
  const sheet = page.getByRole('dialog', { name: 'Tu as une séance en pause' })
  await sheet.getByRole('button', { name: 'Annuler' }).click()
  await expect(sheet).toBeHidden()
  await page.goto('/')
  await page.getByRole('link', { name: 'Reprendre ma séance' }).click()
  const summary = page.getByRole('heading', { name: 'Séance bouclée !' })
  await playUntil(page, 'said', () => summary.isVisible())
  expect(await micCalls()).toBe(0)

  // Un seul exemplaire de chaque fin d'étape, malgré la pause et le rechargement
  await expect
    .poll(
      async () => {
        const response = await page.request.get('/api/events')
        const { events } = (await response.json()) as { events: { type: string }[] }
        const count = (type: string) => events.filter((e) => e.type === type).length
        return [count('session_completed'), count('quiz_completed')]
      },
      { timeout: 20_000 },
    )
    .toEqual([1, 2])
  await page.getByRole('button', { name: 'Retour à l’accueil' }).click()
  await expect(page.getByRole('link', { name: 'Lancer une séance' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Reprendre ma séance' })).toHaveCount(0)
})

test('abandonner montre le bilan et oublie la séance', async ({ page, playwright, baseURL }) => {
  await watchMic(page)
  await register(page, () => createInvitation(playwright.request, baseURL), 'abandon')
  await embark(page)
  await page.getByRole('button', { name: 'Quitter la séance' }).click()
  // Rien de fait : pas de feuille, retour direct
  await expect(page).toHaveURL(/\/$/)

  await page.goto('/session')
  await page.getByRole('switch', { name: /Je ne peux pas parler/ }).click()
  await page.getByRole('button', { name: 'Embarquer' }).click()
  await page.getByRole('button', { name: "Je l'ai dit" }).click()
  await page.getByRole('button', { name: 'Quitter la séance' }).click()
  await page.getByRole('button', { name: 'Abandonner' }).click()
  await expect(page.getByRole('heading', { name: 'Séance interrompue' })).toBeVisible()
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Lancer une séance' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Reprendre ma séance' })).toHaveCount(0)
})
