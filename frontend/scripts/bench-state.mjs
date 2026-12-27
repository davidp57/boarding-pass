// Coût de `computeState` sur de gros journaux, dans un vrai Chromium au processeur bridé.
// Les facteurs 4 et 6 sont ceux que les outils de Chrome associent à un téléphone de milieu et
// d'entrée de gamme. Lancer : `node scripts/bench-state.mjs [taille…]`, depuis `frontend/`.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { chromium } from '@playwright/test'
import { build } from 'vite'

const ROOT = join(import.meta.dirname, '..')
const THEMES = join(ROOT, '..', 'content', 'themes')
const sizes = process.argv.slice(2).map(Number)
if (sizes.length === 0) sizes.push(1_000, 10_000, 50_000)
const RATES = [1, 4, 6]
const RUNS = 15

const { output } = (
  await build({
    root: ROOT,
    configFile: false,
    logLevel: 'error',
    resolve: { alias: { '@': join(ROOT, 'src') } },
    build: {
      write: false,
      lib: { entry: join(ROOT, 'src/core/state/index.ts'), formats: ['iife'], name: 'State' },
    },
  })
)[0]
const themes = readdirSync(THEMES).map((name) =>
  JSON.parse(readFileSync(join(THEMES, name), 'utf-8')),
)

/** Un an de journal : surtout des mots et des quiz, et chaque autre exercice de temps en temps. */
function journal(size) {
  let seed = 1
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const pick = (list) => list[Math.floor(random() * list.length)]
  const start = Date.parse('2026-01-01T08:00:00Z')
  return Array.from({ length: size }, (_, n) => {
    const theme = pick(themes)
    const themeId = theme.id
    const level = pick(Object.values(theme.levels))
    const wordId = pick(level.words).id
    const dialogueId = pick(level.dialogues).id
    const ok = random() > 0.2
    const [type, payload] = pick([
      ...Array(6).fill(['word_said', { themeId, wordId, ok }]),
      ...Array(6).fill(['word_reviewed', { themeId, wordId, ok }]),
      ...Array(6).fill(['quiz_answered', { themeId, quizId: 'listen', questionId: wordId, ok }]),
      ['quiz_completed', { themeId, quizId: 'listen', correct: 4, total: 5 }],
      ['dialogue_completed', { themeId, dialogueId }],
      ['scene_played', { themeId, dialogueId }],
      ['sprint_said', { themeId, wordId, ms: 1000 + Math.floor(random() * 4000) }],
      ['shadowing_completed', { themeId, wordId, ok }],
      ['couch_completed', { themeId, heard: [wordId] }],
      ['session_completed', {}],
    ])
    const ts = new Date(start + ((n + random()) / size) * 360 * 86_400_000)
      .toISOString()
      .replace('Z', '+00:00')
    return { id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, ts, type, payload }
  }).sort(() => random() - 0.5)
}

const browser = await chromium.launch({ args: ['--mute-audio'] })
const page = await browser.newPage()
await page.addScriptTag({ content: output[0].code })
const devtools = await page.context().newCDPSession(page)
const rows = []
for (const size of sizes) {
  const events = journal(size)
  for (const rate of RATES) {
    await devtools.send('Emulation.setCPUThrottlingRate', { rate })
    const ms = await page.evaluate(
      ([events, themes, runs]) => {
        const profile = {
          id: 'bench',
          timezone: 'Europe/Paris',
          genre: 'neutre',
          activeThemes: themes.slice(0, 3).map((theme) => theme.id),
          rewards: [],
        }
        const times = Array.from({ length: runs + 1 }, () => {
          const start = performance.now()
          window.State.computeState(events, profile, themes, '2026-12-27')
          return performance.now() - start
        })
        // Le premier calcul, à froid, est celui de l'ouverture ; les suivants, ceux de chaque action
        const [first, ...next] = times
        return { first, median: next.sort((a, b) => a - b)[Math.floor(runs / 2)] }
      },
      [events, themes, RUNS],
    )
    rows.push({
      événements: size,
      processeur: `÷${rate}`,
      'à froid (ms)': Math.round(ms.first),
      'médiane (ms)': Math.round(ms.median),
    })
  }
}
console.table(rows)
await browser.close()
