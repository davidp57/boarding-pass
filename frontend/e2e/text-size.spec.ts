// Taille de texte et mouvement réduit, sur un petit téléphone (375 × 667) : à 200 %, rien ne
// dépasse sur le côté et les boutons s'atteignent ; à taille normale, le micro se voit sans défiler.
// Aucun son : Chromium muet, synthèse vocale retirée, sons de l'app coupés dans le profil.
import type { Locator, Page } from '@playwright/test'

import { expect, test } from './fixtures'
import { createInvitation, embark, register, TRAVEL } from './support'

test.use({ launchOptions: { args: ['--mute-audio'] }, viewport: { width: 375, height: 667 } })
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true })
    // Un micro que rien n'écoute : l'app affiche son bouton, le test n'y parle pas
    Object.defineProperty(window, 'SpeechRecognition', {
      value: class extends EventTarget {
        start(): void {}
        stop(): void {}
        abort(): void {}
      },
      configurable: true,
    })
  })
})

/** Taille racine doublée, comme le réglage « très grand » du téléphone. */
const enlarge = (page: Page) =>
  page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })

/** Rien ne dépasse, ni la page ni un bouton, et aucun texte ne sort de sa boîte. */
async function expectFits(page: Page): Promise<void> {
  const wrong = await page.evaluate(() => {
    const root = document.documentElement
    const found = root.scrollWidth > root.clientWidth ? ['la page'] : []
    for (const el of document.querySelectorAll<HTMLElement>('main *, nav *, header *')) {
      if (el.closest('.sr-only, svg') || !el.getClientRects().length) continue
      const { left, right } = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      const control = el.matches('a, button, input, select, summary')
      const spills =
        style.display !== 'inline' &&
        style.overflowX === 'visible' &&
        el.clientWidth > 0 &&
        el.scrollWidth > el.clientWidth + 1 &&
        [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())
      if (spills || (control && (left < -1 || right > root.clientWidth + 1)))
        found.push(`${el.tagName} « ${el.textContent?.trim().slice(0, 40)} »`)
    }
    return found
  })
  expect(wrong).toEqual([])
}

/** Une fois l'écran défilé jusqu'à lui, le bouton n'est couvert par rien (`trial` : sans cliquer). */
async function expectReachable(target: Locator): Promise<void> {
  await target.click({ trial: true, timeout: 5_000 })
  await expect(target).toBeInViewport({ ratio: 0.9 })
}

test('à 200 %, accueil, séance, thème et réglages restent utilisables', async ({
  page,
  playwright,
  baseURL,
}) => {
  await register(page, () => createInvitation(playwright.request, baseURL), 'big-text')

  await page.goto('/')
  await enlarge(page)
  const start = page.getByRole('link', { name: 'Lancer une séance de 10 minutes' })
  await expect(start).toBeVisible()
  // Le texte suit vraiment : sans cela, le reste du test ne prouverait rien
  expect(await page.evaluate(() => getComputedStyle(document.body).fontSize)).toBe('32px')
  await expectFits(page)
  await expectReachable(start)
  await expectReachable(page.getByRole('link', { name: 'Réglages' }))

  await page.goto(`/themes/${TRAVEL}`)
  await enlarge(page)
  const activity = page.getByRole('link', { name: /^Mots/ })
  await expect(activity).toBeVisible()
  await expectFits(page)
  await expectReachable(activity)

  for (const path of ['', '/toi', '/voix', '/affichage', '/recompenses', '/compte']) {
    await page.goto(`/reglages${path}`)
    await enlarge(page)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expectFits(page)
  }

  await embark(page)
  await enlarge(page)
  const mic = page.getByRole('button', { name: 'Parler dans le micro' })
  await expect(mic).toBeVisible()
  await expectFits(page)
  await expectReachable(mic)
})

test('à 200 %, « Je l’ai dit » ne recouvre pas le micro, même en 320 px de large', async ({
  page,
  playwright,
  baseURL,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await register(page, () => createInvitation(playwright.request, baseURL), 'big-said')
  // Ni reconnaissance ni enregistreur : les deux boutons sont là d'emblée
  await page.addInitScript(() => {
    for (const api of ['SpeechRecognition', 'webkitSpeechRecognition', 'MediaRecorder'])
      Object.defineProperty(window, api, { value: undefined, configurable: true })
  })
  await page.goto(`/play/${TRAVEL}/words`)
  await enlarge(page)
  const mic = await page.locator('.mic').boundingBox()
  const said = await page.getByRole('button', { name: "Je l'ai dit" }).boundingBox()
  expect(said!.x).toBeGreaterThanOrEqual(mic!.x + mic!.width)
  expect(said!.x + said!.width).toBeLessThanOrEqual(320)
})

test('à taille normale, le micro se voit sans défiler', async ({ page, playwright, baseURL }) => {
  await register(page, () => createInvitation(playwright.request, baseURL), 'normal-text')
  for (const activity of ['words', 'quiz-reverse', 'chain']) {
    await page.goto(`/play/${TRAVEL}/${activity}`)
    const mic = page.getByRole('button', { name: 'Parler dans le micro' })
    await expect(mic).toBeVisible()
    await expect(mic).toBeInViewport({ ratio: 1 })
  }
  expect(await page.evaluate(() => getComputedStyle(document.body).fontSize)).toBe('16px')
})

test('sous animations réduites, rien ne bouge', async ({ page, playwright, baseURL }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await register(page, () => createInvitation(playwright.request, baseURL), 'still')
  for (const path of ['/', '/themes', '/progres', `/play/${TRAVEL}/words`]) {
    await page.goto(path)
    await expect(page.locator('main').first()).toBeVisible()
    // Le tableau des départs et les tampons montrent tout de suite leur état final
    const moving = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => a.playState === 'running' && Number(a.effect?.getTiming().duration) > 1)
        .map((a) => (a as CSSAnimation).animationName),
    )
    expect(moving, path).toEqual([])
  }
})
