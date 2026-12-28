// Micro hors ligne : le réseau se coupe pendant l'activité Mots. L'apprenant s'enregistre et valide
// par « Je l'ai dit » ; le réseau revenu, le micro vérifie de nouveau, sans recharger la page.
// Reconnaissance, enregistreur et micro simulés : le parcours vaut aussi pour WebKit sous Windows.
// Aucun son : voir `fixtures.ts` ; synthèse vocale retirée, sons de l'app coupés dans le profil.
import type { Page } from '@playwright/test'

import { expect, test } from './fixtures'
import { createInvitation, PHRASES, register, TRAVEL } from './support'

async function fakeVoice(page: Page): Promise<void> {
  await page.addInitScript((phrases: string[]) => {
    class Recognition {
      onresult: ((event: unknown) => void) | null = null
      onend: (() => void) | null = null
      onaudiostart: (() => void) | null = null
      start() {
        setTimeout(() => {
          this.onaudiostart?.()
          const result = Object.assign(
            phrases.map((transcript) => ({ transcript })),
            { isFinal: true },
          )
          this.onresult?.({ resultIndex: 0, results: [result] })
          this.onend?.()
        }, 30)
      }
      stop() {}
      abort() {
        this.onend?.()
      }
    }
    class Recorder extends EventTarget {
      state = 'inactive'
      mimeType = 'audio/webm'
      start() {
        this.state = 'recording'
      }
      stop() {
        this.state = 'inactive'
        const data = new Blob(['voix'], { type: this.mimeType })
        this.dispatchEvent(Object.assign(new Event('dataavailable'), { data }))
        this.dispatchEvent(new Event('stop'))
      }
    }
    const set = (target: object, name: string, value: unknown) =>
      Object.defineProperty(target, name, { value, configurable: true })
    set(window, 'speechSynthesis', undefined)
    set(window, 'SpeechRecognition', Recognition)
    set(window, 'webkitSpeechRecognition', undefined)
    set(window, 'MediaRecorder', Recorder)
    // Sous WebKit, l'app passe d'elle-même par le serveur : le réglage impose le navigateur
    localStorage.setItem('bp.asrMode', 'browser')
    set(navigator, 'mediaDevices', {
      // Un faux flux : le WebKit de Playwright n'a pas `MediaStream` sous Windows
      getUserMedia: () => Promise.resolve({ getTracks: () => [], getAudioTracks: () => [] }),
    })
  }, PHRASES)
}

/** Le bandeau « Hors ligne » ne touche ni la barre de progression ni le bouton qui quitte. */
async function expectClear(page: Page): Promise<void> {
  const banner = (await page.getByTestId('offline-indicator').boundingBox())!
  for (const target of [
    page.getByRole('img', { name: /^Étape / }),
    page.getByRole('link', { name: "Quitter l'activité" }),
  ]) {
    const box = (await target.boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(banner.y + banner.height)
  }
}

test('réseau coupé puis rétabli : « Je l’ai dit », puis la vérification revient seule', async ({
  page,
  context,
  playwright,
  baseURL,
}) => {
  await fakeVoice(page)
  await register(page, () => createInvitation(playwright.request, baseURL), 'offline-mic')
  await page.goto(`/play/${TRAVEL}/words`)
  const mic = page.getByRole('button', { name: 'Parler dans le micro' })
  const said = page.getByRole('button', { name: "Je l'ai dit" })
  const zone = page.locator('.mic-zone')
  const next = page.getByRole('button', { name: 'Mot suivant' })

  await expect(said).toHaveCount(0)
  await mic.click()
  await expect(zone).toHaveAttribute('data-mic', 'ok')
  await next.click()

  await context.setOffline(true)
  await expect(page.getByText('Hors ligne, je ne peux pas vérifier ta voix.')).toBeVisible()
  await expect(said).toBeVisible()
  await expectClear(page)
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  await expectClear(page)
  await page.evaluate(() => (document.documentElement.style.fontSize = ''))

  await mic.click()
  await expect(zone).toHaveAttribute('data-capture', 'on')
  await page.getByRole('button', { name: "Arrêter l'enregistrement" }).click()
  await expect(zone).toHaveAttribute('data-mic', 'recorded')
  await expect(page.getByRole('button', { name: 'Moi' })).toBeVisible()
  await said.click()
  await next.click()

  await context.setOffline(false)
  await expect(said).toHaveCount(0)
  await mic.click()
  await expect(zone).toHaveAttribute('data-mic', 'ok')

  // Un mot vérifié, un mot déclaré, un mot vérifié : la règle de « Je l'ai dit » n'a pas changé
  await expect
    .poll(
      async () => {
        const response = await page.request.get('/api/events')
        const { events } = (await response.json()) as {
          events: { type: string; payload: { selfAssessed?: boolean } }[]
        }
        return events
          .filter((e) => e.type === 'word_said')
          .map((e) => Boolean(e.payload.selfAssessed))
      },
      { timeout: 20_000 },
    )
    .toEqual([false, true, false])
})
