// `test` des parcours : celui de Playwright, qui échoue en plus dès que le navigateur refuse une
// ressource au nom de la CSP du serveur (`backend/services/security.py`). Tout parcours l'importe
// d'ici plutôt que de `@playwright/test` : un écran qui charge une ressource nouvelle se voit.

import { expect, test as base, type BrowserContext } from '@playwright/test'

export { expect }

export const test = base.extend<{ cspViolations: string[] }>({
  cspViolations: [
    async ({ browser, context }, use) => {
      const violations: string[] = []
      const watch = (watched: BrowserContext) =>
        void watched.on('console', (message) => {
          if (/content security policy|permissions policy/i.test(message.text()))
            violations.push(message.text())
        })
      watch(context)
      // Et les autres appareils qu'un parcours ouvre lui-même
      browser.on('context', watch)
      await use(violations)
      browser.off('context', watch)
      expect(violations, 'ressources refusées par la CSP').toEqual([])
    },
    { auto: true },
  ],
})
