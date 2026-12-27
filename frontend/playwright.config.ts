// Tests de bout en bout : le vrai backend (base SQLite jetable) sert le front construit,
// comme en production. Lancer avec `npm run test:e2e` (construit le front d'abord).
//
// Python : `E2E_PYTHON` s'il est défini, sinon le `.venv` du dépôt, sinon `python`.

import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { defineConfig, devices } from '@playwright/test'

const root = resolve(import.meta.dirname, '..')
const venvPython =
  process.platform === 'win32'
    ? join(root, '.venv', 'Scripts', 'python.exe')
    : join(root, '.venv', 'bin', 'python')
const python = process.env.E2E_PYTHON ?? (existsSync(venvPython) ? venvPython : 'python')

/** `E2E_PORT` change de port quand un autre parcours tourne déjà sur la machine. */
const PORT = Number(process.env.E2E_PORT ?? 8123)

/** Compte admin de test, créé au démarrage par le serveur (base vide). */
export const E2E_ADMIN = { username: 'e2e-admin', password: 'e2e-admin-password' }

/**
 * Un serveur et une base neuve par moteur : les deux jouent les mêmes parcours, avec les mêmes
 * identifiants. Le nom porte l'heure, le numéro de processus seul ne suffisant pas : Windows le
 * réattribue, et un parcours retombait alors sur les comptes d'un lancement précédent.
 */
function server(port: number) {
  const name = `boarding-pass-e2e-${Date.now()}-${process.pid}-${port}.db`
  return {
    command: `"${python}" -m alembic upgrade head && "${python}" -m uvicorn backend.main:app --port ${port}`,
    cwd: root,
    url: `http://127.0.0.1:${port}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      DATABASE_URL: `sqlite+aiosqlite:///${join(tmpdir(), name).replaceAll('\\', '/')}`,
      JWT_SECRET_KEY: 'e2e-secret-e2e-secret-e2e-secret-e2e',
      ADMIN_USERNAME: E2E_ADMIN.username,
      ADMIN_PASSWORD: E2E_ADMIN.password,
      COOKIE_SECURE: 'false',
    },
  }
}

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    trace: 'retain-on-failure',
    serviceWorkers: 'block',
  },
  // Android sous Chromium et iPhone sous WebKit. WebKit émulé n'est pas Safari sur iOS : il voit
  // les écarts du moteur, pas ceux du micro ni de l'audio d'un vrai téléphone.
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Pixel 7'],
        baseURL: `http://127.0.0.1:${PORT}`,
        launchOptions: { args: ['--mute-audio'] },
      },
    },
    {
      name: 'webkit',
      use: { ...devices['iPhone 13'], baseURL: `http://127.0.0.1:${PORT + 1}` },
    },
  ],
  webServer: [server(PORT), server(PORT + 1)],
})
