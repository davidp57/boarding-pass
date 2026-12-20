// Génère les icônes de l'app (favicon, PWA, Apple) dans public/, depuis un seul dessin :
// un billet d'embarquement blanc, perforé, avec l'avion, sur le fond mandarine de la maquette.
// Usage, depuis frontend/ : node scripts/icons.mjs (Chromium de Playwright fait le rendu).

import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { chromium } from '@playwright/test'

const out = (name) => fileURLToPath(new URL(`../public/${name}`, import.meta.url))

const TANGERINE = '#FF6A3D'
const INK = '#1A1230'
const PLANE =
  'M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z'

/**
 * Billet de 300 × 196 centré sur (256, 256), incliné ; `scale` le réduit pour la zone sûre
 * des icônes masquables (cercle de 80 % du côté).
 */
function ticket(scale) {
  return `
  <g transform="translate(256 256) rotate(-14) scale(${scale}) translate(-150 -98)">
    <rect width="300" height="196" rx="30" fill="#FFFFFF"/>
    <circle cx="206" cy="0" r="20" fill="${TANGERINE}"/>
    <circle cx="206" cy="196" r="20" fill="${TANGERINE}"/>
    <path d="M206 34V162" stroke="${TANGERINE}" stroke-width="8" stroke-linecap="round" stroke-dasharray="2 18"/>
    <g transform="translate(46 34) scale(5.4)" fill="${INK}">
      <path d="${PLANE}" transform="rotate(90 12 12)"/>
    </g>
    <rect x="232" y="58" width="44" height="12" rx="6" fill="${INK}"/>
    <rect x="232" y="92" width="32" height="12" rx="6" fill="${INK}" opacity=".55"/>
    <rect x="232" y="126" width="40" height="12" rx="6" fill="${INK}" opacity=".55"/>
  </g>`
}

/** Icône « any » : carré arrondi ; `maskable` : fond plein, dessin dans la zone sûre. */
function svg({ maskable }) {
  const background = maskable
    ? `<rect width="512" height="512" fill="${TANGERINE}"/>`
    : `<rect width="512" height="512" rx="112" fill="${TANGERINE}"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${background}${ticket(maskable ? 1.08 : 1.32)}</svg>`
}

const icons = [
  { file: 'pwa-192x192.png', size: 192, maskable: false },
  { file: 'pwa-512x512.png', size: 512, maskable: false },
  { file: 'maskable-512x512.png', size: 512, maskable: true },
  // iOS arrondit lui-même et n'accepte pas la transparence : fond plein
  { file: 'apple-touch-icon.png', size: 180, maskable: true },
]

writeFileSync(out('favicon.svg'), `${svg({ maskable: false })}\n`)

const browser = await chromium.launch()
const page = await browser.newPage({ deviceScaleFactor: 1 })
for (const icon of icons) {
  await page.setViewportSize({ width: icon.size, height: icon.size })
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{display:block;width:${icon.size}px;height:${icon.size}px}</style>${svg(icon)}`,
  )
  await page.screenshot({ path: out(icon.file), omitBackground: true })
  console.log(`${icon.file} (${icon.size} px)`)
}
await browser.close()
