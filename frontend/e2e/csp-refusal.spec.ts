// Le contrôle de la CSP de `fixtures.ts` lit les messages de la console, que chaque moteur écrit à sa
// façon : ce parcours provoque un refus, pour que le contrôle ne passe pas à vide sous l'un d'eux.
// Aucun son : voir `fixtures.ts`, et le parcours ne lance aucune activité.

import { expect, test } from './fixtures'

test('un refus de la CSP se voit : image d’un autre site, script en ligne', async ({
  page,
  cspViolations,
}) => {
  await page.goto('/connexion')
  await expect(page.getByRole('button', { name: 'Me connecter' })).toBeVisible()
  expect(cspViolations).toEqual([])
  await page.evaluate(() => {
    new Image().src = 'https://autre.example.org/x.png'
    document.head.append(Object.assign(document.createElement('script'), { text: '1' }))
  })
  await expect.poll(() => cspViolations.length).toBe(2)
  cspViolations.length = 0
})
