// Mise à jour d'un appareil déjà en service (TEC-019), dans un vrai navigateur : l'ancienne base
// locale, nommée d'après le numéro du compte, est reprise dans celle nommée d'après `publicId`.
// L'IndexedDB des tests unitaires est simulée : ici, les verrous entre onglets sont les vrais.
// Aucun son : voir `fixtures.ts`, et le parcours ne lance aucune activité.

import type { Page } from '@playwright/test'

import { expect, test } from './fixtures'

import { E2E_ADMIN } from '../playwright.config'

interface Account {
  id: number
  publicId?: string
  createdAt: string
}

/**
 * Page du même site sans l'app : personne n'y tient de base ouverte. Le test la sert lui-même :
 * sur une réponse JSON du serveur, WebKit sous Linux ajoute une feuille de style que la CSP refuse.
 */
const BLANK = '/e2e-blank'

const databases = (page: Page) =>
  page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name!).sort())

/** Ajoute `count` actions en attente dans la base `name`, créée au besoin comme l'ancienne app. */
function addPending(page: Page, name: string, prefix: string, count: number): Promise<void> {
  return page.evaluate(
    ([name, prefix, count]) =>
      new Promise<void>((resolve, reject) => {
        // `keepOpen` : l'onglet resté sur l'ancienne app garde sa connexion, et écrit par elle
        const holder = window as unknown as { keepOpen?: boolean; db?: IDBDatabase }
        const write = (db: IDBDatabase) => {
          const tx = db.transaction(['events', 'outbox'], 'readwrite')
          for (let i = 0; i < count; i += 1) {
            const event = {
              id: `${prefix}-0000-4000-8000-${String(i).padStart(12, '0')}`,
              ts: '2026-12-26T18:04:11.000+01:00',
              type: 'word_said',
              payload: { themeId: 'travel-airport-hotel', wordId: 'breakfast', ok: true },
            }
            tx.objectStore('events').put(event)
            tx.objectStore('outbox').put(event)
          }
          tx.oncomplete = () => {
            if (holder.keepOpen) holder.db = db
            else db.close()
            resolve()
          }
          tx.onerror = () => reject(tx.error)
        }
        if (holder.db) return write(holder.db)
        const open = indexedDB.open(name, 1)
        open.onupgradeneeded = () => {
          open.result.createObjectStore('events', { keyPath: 'id' })
          open.result.createObjectStore('outbox', { keyPath: 'id' })
          open.result.createObjectStore('meta')
        }
        open.onerror = () => reject(open.error)
        open.onsuccess = () => write(open.result)
      }),
    [name, prefix, count] as const,
  )
}

/** Un profil modifié sur l'appareil, que le serveur n'a pas encore reçu. */
function addPendingProfile(page: Page, name: string, profile: object): Promise<void> {
  return page.evaluate(
    ([name, profile]) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open(name)
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const tx = open.result.transaction('meta', 'readwrite')
          tx.objectStore('meta').put({ profile, dirty: true }, 'profile')
          tx.oncomplete = () => {
            open.result.close()
            resolve()
          }
          tx.onerror = () => reject(tx.error)
        }
      }),
    [name, profile] as const,
  )
}

async function storedIds(page: Page): Promise<string[]> {
  const ids: string[] = []
  for (let after = 0; ; ) {
    const response = await page.request.get(`/api/events?after=${after}&limit=500`)
    const body = (await response.json()) as {
      events: { id: string }[]
      nextAfter: number
      hasMore: boolean
    }
    ids.push(...body.events.map((e) => e.id))
    after = body.nextAfter
    if (!body.hasMore) return ids
  }
}

test('un appareil en service change de base sans rien perdre, même avec deux onglets', async ({
  page,
  context,
}) => {
  // Le WebKit de Playwright sous Windows met environ 16 ms par écriture IndexedDB (mesuré hors de
  // l'app le 2026-12-27) : recopier les 700 actions y prend plus de 20 s
  test.setTimeout(180_000)
  const slow = { timeout: 60_000 }
  await context.route(`**${BLANK}`, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>vide</title>' }),
  )
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const login = await page.request.post('/api/auth/login', { data: E2E_ADMIN })
  const account = (await login.json()) as Account
  const legacy = `boarding-pass-user-${account.id}`
  const current = `boarding-pass-account-${account.publicId}`

  // L'appareil d'avant la mise à jour : compte gardé sans `publicId`, 700 actions en attente
  await page.goto(BLANK)
  await page.evaluate((old) => localStorage.setItem('bp.account', JSON.stringify(old)), {
    ...account,
    publicId: undefined,
  })
  await addPending(page, legacy, 'aaaaaaaa', 700)
  // Le profil n'est réglé que dans l'ancienne base : pour le serveur, ce compte est encore neuf.
  // Le parcours d'accueil ne doit pourtant jamais s'ouvrir, ni pendant la reprise ni après.
  const fresh = (await (await page.request.get('/api/profile')).json()) as object
  await addPendingProfile(page, legacy, { ...fresh, updatedAt: new Date().toISOString() })
  const visited: string[] = []
  page.on('framenavigated', (frame) => visited.push(new URL(frame.url()).pathname))

  // Un second onglet, resté sur l'ancienne app, tient la base ouverte
  const oldTab = await context.newPage()
  await oldTab.goto(BLANK)
  await oldTab.evaluate(() => ((window as unknown as { keepOpen: boolean }).keepOpen = true))
  await addPending(oldTab, legacy, 'bbbbbbbb', 1)

  // La mise à jour : tout part au serveur, l'ancienne base attend l'autre onglet
  await page.goto('/')
  await expect.poll(async () => (await storedIds(page)).length, slow).toBe(701)
  expect(await databases(page)).toEqual([current, legacy])

  // L'autre onglet écrit encore, puis se ferme : son action n'est pas perdue
  await addPending(oldTab, legacy, 'cccccccc', 1)
  await oldTab.close()
  await page.goto('/')
  await expect.poll(async () => (await storedIds(page)).length, slow).toBe(702)
  await expect.poll(() => databases(page), slow).toEqual([current])

  // Relancer ne recrée rien
  await page.goto('/')
  await expect(page.getByRole('navigation').first()).toBeVisible(slow)
  expect(await databases(page)).toEqual([current])
  expect(new Set(await storedIds(page)).size).toBe(702)
  expect(visited).not.toContain('/bienvenue')
  expect(errors).toEqual([])
})
