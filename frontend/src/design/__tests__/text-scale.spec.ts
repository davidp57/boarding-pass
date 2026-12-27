// Garde de l'échelle de texte (docs/design-system.md) : une taille en px ne suit pas le réglage du
// téléphone, et une taille en rem échappe aux bornes de `--text-unit`.
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

const SRC = resolve(import.meta.dirname, '../..')
const tokens = readFileSync(join(SRC, 'design/tokens.css'), 'utf8')

/** Déclarations `font` et `font-size` d'un fichier dont la taille est écrite en px ou en rem. */
function fixedSizes(source: string): string[] {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, '')
  const declarations = css.match(/(?<![\w-])font(-size)?\s*[:=][^;{}>]*/g) ?? []
  const inScript = css.match(/fontSize\s*[:=][^;,}]*/g) ?? []
  return [...declarations, ...inScript].filter((d) => /\d(px|rem)\b/.test(d))
}

const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter(
  (file) => /\.(vue|css|ts)$/.test(file) && !file.includes('__tests__'),
)

describe('échelle de texte', () => {
  it('le contrôle reconnaît les écritures interdites', () => {
    const bad = [
      'p { font-size: 14px; }',
      'p { font-size: 1.2rem }',
      'p { font-size: clamp(var(--text-22), 7vw, 28px); }',
      'p { font: 700 15px/1.2 var(--f-body); }',
      '<p style="font-size: 14px">',
      '<text font-size="14px">',
      ':style="{ fontSize: \'14px\' }"',
    ]
    expect(bad.filter((css) => fixedSizes(css).length !== 1)).toEqual([])
    const good = ['p { font-size: var(--text-14); }', 'p { font-size: 0.9em; }']
    expect(good.flatMap(fixedSizes)).toEqual([])
  })

  it('aucune taille de texte en px ni en rem dans src', () => {
    expect(files.length).toBeGreaterThan(100)
    const found = files.flatMap((file) =>
      fixedSizes(readFileSync(join(SRC, file), 'utf8')).map((d) => `${file} : ${d}`),
    )
    expect(found).toEqual([])
  })

  it('chaque variable employée existe, et vaut son nom à 16 px', () => {
    const scale = new Map(
      [
        ...tokens.matchAll(/--text-(\d+): calc\(var\(--text-unit\) \* ([\d.]+)(?: \+ (\d+)px)?\)/g),
      ].map(([, name, factor, extra]) => [name!, Number(factor) * 16 + Number(extra ?? 0)]),
    )
    for (const [name, px] of scale) expect(px).toBe(Number(name))
    const used = new Set(
      files.flatMap((file) =>
        [...readFileSync(join(SRC, file), 'utf8').matchAll(/var\(--text-(\d+)\)/g)].map(
          (m) => m[1]!,
        ),
      ),
    )
    expect([...used].filter((name) => !scale.has(name))).toEqual([])
  })
})
