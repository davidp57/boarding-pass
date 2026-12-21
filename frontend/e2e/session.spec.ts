// Séance de 10 minutes de bout en bout : une personne invitée s'inscrit, active le thème Voyage,
// embarque sur `/session` et va jusqu'au bilan. Deux fois :
// - avec une reconnaissance vocale simulée, qui « entend » toutes les phrases du thème : le
//   comparateur y trouve celle qui est attendue, et chaque étape se valide au micro ;
// - sur un navigateur qui ne sait pas écouter, avec le repli « Je l'ai dit ».
// Le dialogue de la séance est tiré au sort (trous ou scène) : le parcours sait faire les deux.
// Aucun son : Chromium muet, synthèse vocale retirée, sons de l'app coupés dans le profil.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { expect, test, type Page } from '@playwright/test'

import { E2E_ADMIN } from '../playwright.config'

const TRAVEL = 'travel-airport-hotel'

interface ThemeLevel {
  words: { en: string; example: { en: string } }[]
  dialogues: { id: string; kind?: string; lines: { en: string }[] }[]
}
/** Le niveau débutant, celui que joue un profil neuf. */
const theme = (
  JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../../content/themes', `${TRAVEL}.json`), 'utf8'),
  ) as { levels: { beginner: ThemeLevel } }
).levels.beginner

const GAP = /\[([^\]]+)\]/g
const plain = (en: string) => en.replace(GAP, '$1')
/** Tout ce que l'apprenant peut avoir à dire dans le thème. */
const PHRASES = [
  ...theme.words.flatMap((w) => [w.en, w.example.en]),
  ...theme.dialogues.flatMap((d) => d.lines.map((l) => plain(l.en))),
]
/** Textes des trous de chaque dialogue, dans l'ordre de lecture. */
const GAPS = new Map(
  theme.dialogues.map((d) => [
    d.id,
    d.lines.flatMap((l) => [...l.en.matchAll(GAP)].map((m) => m[1]!)),
  ]),
)

test.use({ launchOptions: { args: ['--mute-audio'] } })

type Mode = 'mic' | 'said'

/** Crée un compte par invitation, active le thème Voyage et coupe les sons de l'app. */
async function register(page: Page, invite: () => Promise<string>, username: string) {
  await page.goto(`/invitation/${await invite()}`)
  await page.getByLabel('Identifiant').fill(username)
  await page.getByLabel('Mot de passe', { exact: true }).fill('long-enough-password')
  await page.getByLabel('Mot de passe, encore une fois').fill('long-enough-password')
  await page.getByRole('button', { name: 'Créer mon compte' }).click()
  await expect(page).toHaveURL(/\/$/)
  const profile = await page.request.get('/api/profile')
  const current = (await profile.json()) as Record<string, unknown>
  const saved = await page.request.put('/api/profile', {
    data: {
      ...current,
      activeThemes: [TRAVEL],
      soundsEnabled: false,
      updatedAt: new Date().toISOString(),
    },
  })
  expect(saved.ok()).toBe(true)
}

/** Clique le bouton s'il est là, visible et actif ; dit s'il a cliqué. */
async function tap(page: Page, name: string | RegExp): Promise<boolean> {
  const button = page.getByRole('button', { name, exact: typeof name === 'string' }).first()
  // L'écran change sous nos pieds (étape suivante, bouton qui s'efface) : rien ne doit attendre
  try {
    if (!(await button.isVisible()) || !(await button.isEnabled({ timeout: 500 }))) return false
    await button.click({ timeout: 2_000 })
    return true
  } catch {
    return false
  }
}

/** Remplit le dialogue à trous dans l'ordre de lecture, puis le fait vérifier. */
async function fillGaps(page: Page): Promise<void> {
  // Le thème n'a qu'une scène : le check-in à Séoul
  const dialogue = theme.dialogues.find((d) => (d.kind ?? 'scene') === 'scene')!
  const bank = page.getByRole('list', { name: 'Banque de mots' })
  for (const text of GAPS.get(dialogue.id)!) {
    const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    await bank.getByRole('button', { name: new RegExp(`^${escaped}(\\s*×\\d+)?$`) }).click()
  }
  await page.getByRole('button', { name: 'Vérifier' }).click()
}

/** Une action de l'apprenant sur ce que montre l'écran ; `false` s'il n'y a rien à faire. */
async function act(page: Page, mode: Mode): Promise<boolean> {
  if (await tap(page, 'Jouer la scène')) return true
  if (await page.getByRole('list', { name: 'Banque de mots' }).isVisible()) {
    await fillGaps(page)
    return true
  }
  const option = page.locator('.option:not([aria-disabled="true"])').first()
  if (await option.isVisible()) {
    await option.click({ timeout: 2_000 }).catch(() => undefined)
    return true
  }
  for (const next of ['Mot suivant', 'Suivant', 'Réplique suivante', 'Terminer'])
    if (await tap(page, next)) return true
  if (mode === 'said') return tap(page, "Je l'ai dit")
  // Micro simulé : seulement s'il attend une phrase (pas pendant l'écoute ni après un succès)
  if (await page.locator('.mic-zone[data-mic="idle"], .mic-zone[data-mic="retry"]').isVisible())
    return tap(page, 'Parler dans le micro')
  return false
}

/** Joue toute la séance, du programme au bilan. */
async function fly(page: Page, mode: Mode): Promise<void> {
  await page.goto('/session')
  await expect(page.getByRole('heading', { name: /^Ta séance de \d+ min$/ })).toBeVisible()
  await page.getByRole('button', { name: 'Embarquer' }).click()
  await expect(page.getByRole('progressbar', { name: 'Progression de la séance' })).toBeVisible()

  const summary = page.getByRole('heading', { name: 'Séance bouclée !' })
  const deadline = Date.now() + 150_000
  while (!(await summary.isVisible())) {
    expect(Date.now(), 'la séance aurait dû finir').toBeLessThan(deadline)
    if (!(await act(page, mode))) await page.waitForTimeout(150)
  }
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

  test.beforeEach(async ({ playwright, baseURL }) => {
    invite = async () => {
      const admin = await playwright.request.newContext({ baseURL })
      expect((await admin.post('/api/auth/login', { data: E2E_ADMIN })).ok()).toBe(true)
      const invitation = await admin.post('/api/admin/invitations', { data: { role: 'learner' } })
      const { token } = (await invitation.json()) as { token: string }
      await admin.dispose()
      return token
    }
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
