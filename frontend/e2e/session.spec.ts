// Séance de 10 minutes de bout en bout : une personne invitée s'inscrit, active le thème Voyage,
// embarque sur `/session` et va jusqu'au bilan. Deux fois :
// - avec une reconnaissance vocale simulée, qui « entend » toutes les phrases du thème : le
//   comparateur y trouve celle qui est attendue, et chaque étape se valide au micro ;
// - sur un navigateur qui ne sait pas écouter, avec le repli « Je l'ai dit ».
// Le dialogue de la séance est tiré au sort (trous ou scène) : le parcours sait faire les deux.
// Aucun son : Chromium muet, synthèse vocale retirée, sons de l'app coupés dans le profil.

import type { Page } from '@playwright/test'

import { expect, test } from './fixtures'

import { createInvitation, embark, PHRASES, playUntil, register, type Mode } from './support'

test.use({ launchOptions: { args: ['--mute-audio'] } })

/** Joue toute la séance, du programme au bilan. */
async function fly(page: Page, mode: Mode): Promise<void> {
  await embark(page)
  const summary = page.getByRole('heading', { name: 'Séance bouclée !' })
  await playUntil(page, mode, () => summary.isVisible())
}

interface ServerEvent {
  type: string
  payload: Record<string, unknown>
}

async function serverEvents(page: Page): Promise<ServerEvent[]> {
  const response = await page.request.get('/api/events')
  return ((await response.json()) as { events: ServerEvent[] }).events
}

async function checkSummary(page: Page, mode: Mode): Promise<void> {
  const gained = Number((await page.locator('.summary .sr-only').textContent())?.split(' ')[0])
  expect(gained).toBeGreaterThan(0)
  await expect(page.getByRole('img', { name: /^Tampon : 1er mot/ })).toBeVisible()

  // Les événements partent au serveur, session_completed compris
  await expect
    .poll(async () => (await serverEvents(page)).some((e) => e.type === 'session_completed'), {
      timeout: 20_000,
    })
    .toBe(true)
  const events = await serverEvents(page)
  const types = new Set(events.map((e) => e.type))
  expect(types).toContain('word_said')
  expect(types).toContain('quiz_completed')
  expect(types.has('dialogue_completed') || types.has('scene_played')).toBe(true)
  const quizzes = events.filter((e) => e.type === 'quiz_completed').map((e) => e.payload.quizId)
  expect(quizzes.sort()).toEqual(['listening', 'listening-reverse'])
  // Au micro, rien n'est auto-évalué ; avec le repli, chaque mot l'est
  const words = events.filter((e) => e.type === 'word_said')
  for (const word of words) expect(Boolean(word.payload.selfAssessed)).toBe(mode === 'said')

  // Les gains survivent à un rechargement
  await page.getByRole('button', { name: 'Retour à l’accueil' }).click()
  await expect(page).toHaveURL(/\/$/)
  await page.reload()
  await page.goto('/progres')
  await expect(page.getByRole('img', { name: /^Tampon : 1er mot/ }).first()).toBeVisible()
}

test.describe('séance de 10 minutes', () => {
  let invite: () => Promise<string>

  test.beforeEach(({ playwright, baseURL }) => {
    invite = () => createInvitation(playwright.request, baseURL)
  })

  test('au micro, avec une reconnaissance simulée', async ({ page }) => {
    test.setTimeout(180_000)
    await page.addInitScript((phrases: string[]) => {
      // Pas de synthèse : aucun son
      Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true })
      class FakeRecognition {
        lang = ''
        continuous = false
        interimResults = false
        maxAlternatives = 1
        onresult: ((event: unknown) => void) | null = null
        onerror: ((event: unknown) => void) | null = null
        onend: (() => void) | null = null
        onspeechend: (() => void) | null = null
        onaudiostart: (() => void) | null = null
        start() {
          setTimeout(() => {
            this.onaudiostart?.()
            // Toutes les phrases du thème en alternatives : la bonne est forcément dedans
            const result = Object.assign(
              phrases.map((transcript) => ({ transcript })),
              { isFinal: true },
            )
            this.onresult?.({ resultIndex: 0, results: [result] })
            this.onspeechend?.()
          }, 30)
        }
        stop() {
          setTimeout(() => this.onend?.(), 10)
        }
        abort() {
          this.onerror?.({ error: 'aborted' })
          this.onend?.()
        }
      }
      Object.defineProperty(window, 'SpeechRecognition', {
        value: FakeRecognition,
        configurable: true,
      })
      Object.defineProperty(window, 'webkitSpeechRecognition', {
        value: undefined,
        configurable: true,
      })
    }, PHRASES)

    await register(page, invite, 'session-mic')
    await fly(page, 'mic')
    await checkSummary(page, 'mic')
  })

  test('avec le repli « Je l’ai dit », sans reconnaissance vocale', async ({ page }) => {
    test.setTimeout(180_000)
    // Ni reconnaissance du navigateur, ni enregistreur (sans lui, pas de reconnaissance par le
    // serveur non plus) : seul « Je l'ai dit » reste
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

    await register(page, invite, 'session-said')
    await fly(page, 'said')
    await checkSummary(page, 'said')
  })
})
