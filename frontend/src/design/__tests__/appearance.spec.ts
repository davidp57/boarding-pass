// Le réglage d'apparence, et le script servi à part qui l'applique avant le premier affichage.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { memoryStorage } from '@/views/__tests__/gameFixture'

import { APPEARANCE_KEY, getAppearance, setAppearance } from '../appearance'

const root = process.cwd()
const html = readFileSync(resolve(root, 'index.html'), 'utf-8')
const script = readFileSync(resolve(root, 'public/appearance.js'), 'utf-8')

/** La page telle que le navigateur la reçoit, avant tout script. */
function freshPage(): void {
  delete document.documentElement.dataset.theme
  document.head.innerHTML = (html.match(/<meta name="theme-color"[^>]*>/g) ?? []).join('')
}
const look = () => ({
  theme: document.documentElement.dataset.theme,
  colors: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) =>
    m.getAttribute('content'),
  ),
})

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  freshPage()
})
afterEach(() => {
  vi.unstubAllGlobals()
  freshPage()
})

describe('apparence', () => {
  it.each(['light', 'dark', 'auto'] as const)('%s : le script fait comme le réglage', (choice) => {
    setAppearance(choice)
    const chosen = look()
    freshPage()
    new Function(script)()
    expect(look()).toEqual(chosen)
    expect(getAppearance()).toBe(choice)
  })

  it('forcée en sombre, puis rendue au téléphone', () => {
    const before = look()
    expect(before.colors).toHaveLength(2)
    setAppearance('dark')
    expect(look()).toEqual({ theme: 'dark', colors: ['#17112b', '#17112b'] })
    setAppearance('auto')
    expect(look()).toEqual(before)
    expect(localStorage.getItem(APPEARANCE_KEY)).toBeNull()
  })

  it('valeur inconnue : celle du téléphone', () => {
    localStorage.setItem(APPEARANCE_KEY, 'rose')
    const before = look()
    new Function(script)()
    expect(look()).toEqual(before)
    expect(getAppearance()).toBe('auto')
  })

  it('la page charge le script d’un fichier, avant l’app, après les couleurs qu’il corrige', () => {
    const at = html.indexOf('<script src="/appearance.js"></script>')
    expect(at).toBeGreaterThan(html.lastIndexOf('name="theme-color"'))
    expect(at).toBeLessThan(html.indexOf('</head>'))
    // La politique de sécurité refuse les scripts écrits dans la page
    expect(html.match(/<script(?![^>]*\bsrc=)/)).toBeNull()
  })
})
