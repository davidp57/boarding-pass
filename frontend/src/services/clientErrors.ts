// Erreurs de l'app remontées au serveur, qui les écrit dans son journal (voir docs/api.md,
// « Erreurs du front »). Il part le message, la pile, le nom de la route et la version : jamais
// le contenu d'un champ, la voix, le texte reconnu ni une adresse, qui peut porter un jeton.

import type { App } from 'vue'
import type { Router } from 'vue-router'

import { clientErrorsApi, NetworkError } from './api'
import { isChunkError } from './pwa/chunks'
import { APP_VERSION, GIT_SHA } from './version'

/** Envois par ouverture de l'app : une erreur en boucle ne noie pas le journal. */
export const MAX_REPORTS = 5
/** Taille du corps envoyé ; le serveur refuse au-delà de 4 096 octets. */
export const MAX_REPORT_BYTES = 4000
const MAX_MESSAGE = 500

/** Sans intérêt : aucun détail (script d'une extension), ou un avertissement du navigateur. */
const NOISE = /^(Script error|ResizeObserver loop)/

/**
 * Retire d'un texte technique ce qui peut venir de l'apprenant ou ouvrir un compte :
 * les adresses (il reste le fichier de l'app et la ligne), les extraits entre guillemets doubles
 * (`JSON.parse` cite le texte qu'il n'a pas su lire) et les suites longues (jetons).
 */
export function scrub(text: string): string {
  return text
    .replace(/\b[a-z][a-z+.-]*:\/\/[^\s)'"]+/gi, (url) => {
      const file = /\/assets\/[^\s?#]+$/.exec(url)
      return file ? file[0] : '(adresse)'
    })
    .replace(/\/(invitations?|reinitialisation|reset-links?)\/[^\s)'"]+/gi, '/$1/…')
    .replace(/"[^"]*"/g, '"…"')
    .replace(/“[^”]*”/g, '“…”')
    .replace(/[\w-]{32,}/g, '…')
}

function describe(error: unknown): { message: string; stack: string } {
  if (!(error instanceof Error)) {
    // Un rejet peut porter n'importe quelle valeur : seule sa nature part
    return { message: `Valeur levée qui n'est pas une erreur (${typeof error})`, stack: '' }
  }
  const title = `${error.name}: ${error.message}`
  const stack = error.stack ?? ''
  // Chrome répète le titre en tête de la pile, Safari non
  return {
    message: wellFormed(scrub(title).slice(0, MAX_MESSAGE)),
    stack: wellFormed(scrub(stack.startsWith(title) ? stack.slice(title.length) : stack).trim()),
  }
}

/** Un emoji coupé en deux ferait refuser l'envoi entier par le serveur. */
const wellFormed = (text: string) => text.replace(/\p{Surrogate}/gu, '')

const size = (report: object) => new TextEncoder().encode(JSON.stringify(report)).length

const seen = new Set<string>()
let sent = 0

/** Pour les tests : comme à l'ouverture de l'app. */
export function resetClientErrors(): void {
  seen.clear()
  sent = 0
}

/** Envoie une erreur au serveur, une seule fois. Hors ligne ou sans session, elle est perdue. */
export function reportError(error: unknown, route: string): void {
  // Le réseau qui manque n'est pas un défaut de l'app
  if (error instanceof NetworkError) return
  // Un morceau périmé après une mise à jour du serveur non plus : chaque app ouverte en enverrait
  if (isChunkError(error)) return
  const { message, stack } = describe(error)
  // La même erreur, levée au même endroit, peut remonter par des chemins différents
  const key = `${message}\n${stack.split('\n', 1)[0]}`
  if (sent >= MAX_REPORTS || seen.has(key)) return
  seen.add(key)
  sent += 1
  const report = { message, stack, route, version: APP_VERSION, commit: GIT_SHA }
  while (size(report) > MAX_REPORT_BYTES) {
    report.stack = wellFormed(report.stack.slice(0, Math.floor(report.stack.length * 0.8)))
  }
  void clientErrorsApi.report(report).catch(() => undefined)
}

/** Branche les trois portes par où sort une erreur : Vue, le navigateur, les promesses. */
export function installErrorReporting(app: App, router: Router): void {
  const report = (error: unknown) => {
    const { name } = router.currentRoute.value
    reportError(error, typeof name === 'string' ? name : '')
  }
  app.config.errorHandler = (error) => {
    // Vue n'écrit plus rien dans la console dès qu'un gestionnaire est posé
    console.error(error)
    report(error)
  }
  window.addEventListener('error', (event) => {
    if (NOISE.test(event.message)) return
    report(event.error ?? new Error(event.message))
  })
  window.addEventListener('unhandledrejection', (event) => report(event.reason))
}
