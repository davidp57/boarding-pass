// Budget du fichier d'entrée : tout téléphone le lit en entier avant le premier écran.
// Échoue au-delà. Le contenu d'un thème ou d'un écran se charge à part (`import()`), pas ici.
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const BUDGET_KB = 300

const dist = join(import.meta.dirname, '..', 'dist')
const html = readFileSync(join(dist, 'index.html'), 'utf-8')
// Les morceaux que la page charge d'emblée : l'entrée, et ce que Vite précharge avec elle
const files = [
  ...html.matchAll(/<script[^>]+src="([^"]+\.js)"/g),
  ...html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+\.js)"/g),
].map((match) => match[1])
const entry = files.filter((file) => file.startsWith('/assets/'))
if (entry.length === 0) throw new Error('Fichier d’entrée introuvable dans dist/index.html')

const kb = entry.reduce((sum, file) => sum + statSync(join(dist, file)).size, 0) / 1000
console.log(`Fichier d'entrée : ${kb.toFixed(0)} Ko sur ${BUDGET_KB} Ko (${entry.join(', ')})`)
if (kb > BUDGET_KB) {
  console.error('Budget dépassé : voir docs/architecture.md, « Poids du front ».')
  process.exit(1)
}
