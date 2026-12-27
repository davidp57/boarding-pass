import { describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'

import { createCatalog } from '../catalog'
import { summarize } from '../summary'
import { files } from './files'

const file = files.find(({ id }) => id === 'kdramas')!

function lazy(load: () => Promise<typeof file>) {
  return createCatalog([], { summaries: [summarize(file)], load })
}

describe('contenu chargé à la demande', () => {
  it('le sommaire suffit au tableau des départs et aux niveaux des mots', () => {
    const catalog = lazy(() => new Promise(() => undefined))
    const word = file.levels.intermediate!.words[0]!
    expect(catalog.getSummary('kdramas')).toMatchObject({ title: file.title, emoji: file.emoji })
    expect(catalog.levelOfWord('kdramas', word.id)).toBe('intermediate')
    expect(JSON.stringify(catalog.themes)).not.toContain(word.example.en)
    expect(catalog.getTheme('kdramas', {})).toBeUndefined()
  })

  it('charge une seule fois, et prévient qui lisait déjà le thème', async () => {
    const load = vi.fn(async () => file)
    const catalog = lazy(load)
    const title = computed(() => catalog.getTheme('kdramas', {})?.title)
    expect(title.value).toBeUndefined()
    expect(catalog.themeStatus('kdramas')).toBe('loading')
    await Promise.all([catalog.loadTheme('kdramas'), catalog.loadTheme('kdramas')])
    await catalog.loadTheme('kdramas')
    expect(load).toHaveBeenCalledTimes(1)
    expect(catalog.themeStatus('kdramas')).toBe('ready')
    expect(title.value).toBe(file.title)
  })

  it('après un échec, un nouvel appel réessaie', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const load = vi.fn(async () => file).mockRejectedValueOnce(new TypeError('hors ligne'))
    const catalog = lazy(load)
    await catalog.loadTheme('kdramas')
    expect(catalog.themeStatus('kdramas')).toBe('failed')
    await catalog.loadTheme('kdramas')
    expect(catalog.themeStatus('kdramas')).toBe('ready')
  })

  it('un thème retiré du catalogue ne se charge pas', async () => {
    const load = vi.fn(async () => file)
    const catalog = lazy(load)
    await catalog.loadTheme('parti')
    expect(catalog.themeStatus('parti')).toBe('unknown')
    expect(load).not.toHaveBeenCalled()
  })
})
