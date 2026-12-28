// Aides communes aux parcours de bout en bout : compte invité, thème Voyage à bord, et de quoi jouer
// chaque étape d'une séance comme le ferait l'apprenant.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { expect, type APIRequest, type Page } from '@playwright/test'

import { E2E_ADMIN } from '../playwright.config'

export const TRAVEL = 'travel-airport-hotel'

export interface ThemeLevel {
  words: { en: string; example: { en: string } }[]
  dialogues: { id: string; kind?: string; lines: { en: string }[] }[]
}
/** Le niveau débutant, celui que joue un profil neuf. */
export const theme = (
  JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../../content/themes', `${TRAVEL}.json`), 'utf8'),
  ) as { levels: { beginner: ThemeLevel } }
).levels.beginner

const GAP = /\[([^\]]+)\]/g
const plain = (en: string) => en.replace(GAP, '$1')
/** Tout ce que l'apprenant peut avoir à dire dans le thème. */
export const PHRASES = [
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

export type Mode = 'mic' | 'said'

/** Crée un compte par invitation, active le thème Voyage et coupe les sons de l'app. */
export async function register(page: Page, invite: () => Promise<string>, username: string) {
  await page.goto(`/invitation/${await invite()}`)
  await page.getByLabel('Identifiant').fill(username)
  await page.getByLabel('Mot de passe', { exact: true }).fill('long-enough-password')
  await page.getByRole('button', { name: 'Créer mon compte' }).click()
  await expect(page).toHaveURL(/\/bienvenue$/)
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
export async function tap(page: Page, name: string | RegExp): Promise<boolean> {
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
export async function act(page: Page, mode: Mode): Promise<boolean> {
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

/** Crée une invitation avec le compte admin ; rend son jeton. */
export async function createInvitation(request: APIRequest, baseURL?: string): Promise<string> {
  const admin = await request.newContext({ baseURL })
  expect((await admin.post('/api/auth/login', { data: E2E_ADMIN })).ok()).toBe(true)
  const invitation = await admin.post('/api/admin/invitations', { data: { role: 'learner' } })
  const { token } = (await invitation.json()) as { token: string }
  await admin.dispose()
  return token
}

/** Ouvre le programme du jour et embarque. */
export async function embark(page: Page): Promise<void> {
  await page.goto('/session')
  await expect(page.getByRole('heading', { name: /^Ta séance de \d+ min$/ })).toBeVisible()
  await page.getByRole('button', { name: 'Embarquer' }).click()
  await expect(page.getByRole('progressbar', { name: 'Progression de la séance' })).toBeVisible()
}

/** Joue jusqu'à ce que `done` soit vrai. */
export async function playUntil(page: Page, mode: Mode, done: () => Promise<boolean>) {
  const deadline = Date.now() + 150_000
  while (!(await done())) {
    expect(Date.now(), 'la séance aurait dû avancer').toBeLessThan(deadline)
    if (!(await act(page, mode))) await page.waitForTimeout(150)
  }
}

/** MP3 silencieux d'environ une demi-seconde : trames MPEG-2, 24 kHz, 48 kbit/s, mono, vides. */
export function silentMp3(): Buffer {
  const frame = Buffer.alloc(144)
  frame.set([0xff, 0xf3, 0x64, 0xc4])
  return Buffer.concat(Array.from({ length: 20 }, () => frame))
}
