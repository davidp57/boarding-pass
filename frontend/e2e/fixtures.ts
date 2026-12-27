// `test` des parcours : celui de Playwright, qui échoue en plus dès que le navigateur refuse une
// ressource au nom de la CSP du serveur (`backend/services/security.py`). Tout parcours l'importe
// d'ici plutôt que de `@playwright/test` : un écran qui charge une ressource nouvelle se voit.

import { expect, test as base } from '@playwright/test'

export { expect }

export const test = base.extend<{ cspViolations: string[] }>({
  cspViolations: [
    async ({ context }, use) => {
      const violations: string[] = []
      context.on('console', (message) => {
        if (/content security policy|permissions policy/i.test(message.text()))
          violations.push(message.text())
      })
      await use(violations)
      expect(violations, 'ressources refusées par la CSP').toEqual([])
    },
    { auto: true },
  ],
})
