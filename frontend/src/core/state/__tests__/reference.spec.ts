// Journal de référence : chaque type d'événement, des thèmes joués à plusieurs niveaux, un thème
// complet, un thème retiré, des doublons et des dates illisibles, dans le désordre.
// `fixtures/reference-state.json` est l'état qu'en tirait `computeState` quand tout le contenu des
// thèmes était dans le fichier d'entrée (commit 034b5c1). Il ne doit pas bouger.
// Ses missions viennent du contenu : les réécrire oblige à le refaire (`npx vitest run -u reference`).
import { describe, expect, it } from 'vitest'

import { files } from '@/content/__tests__/files'
import { createCatalog } from '@/content/catalog'
import { summarize } from '@/content/summary'
import { EVENT_TYPES, type GameEvent } from '@/core/events'

import type { Catalog } from '../catalog'
import { computeState } from '../computeState'
import journal from './fixtures/reference-journal.json'
import { REFERENCE_DAY, referenceProfile } from './reference'

const events = journal as GameEvent[]
const STATE = './fixtures/reference-state.json'
const stateWith = (themes: Catalog) =>
  JSON.stringify(computeState(events, referenceProfile, themes, REFERENCE_DAY), null, 1) + '\n'

describe('journal de référence', () => {
  it('couvre chaque type d’événement', () => {
    const types = new Set(events.map((event) => event.type))
    expect(EVENT_TYPES.filter((type) => !types.has(type))).toEqual([])
  })

  it('donne le même état avec les fichiers entiers qu’avec leur sommaire', async () => {
    await expect(stateWith(files)).toMatchFileSnapshot(STATE)
    await expect(stateWith(files.map(summarize))).toMatchFileSnapshot(STATE)
  })

  it('donne le même état avec aucun thème chargé, un seul, puis tous', async () => {
    const catalog = createCatalog([], {
      summaries: files.map(summarize),
      load: async (id) => files.find((file) => file.id === id)!,
    })
    const ready = () => files.filter(({ id }) => catalog.themeStatus(id) === 'ready').length
    expect(ready()).toBe(0)
    await expect(stateWith(catalog.themes)).toMatchFileSnapshot(STATE)
    await catalog.loadTheme(referenceProfile.activeThemes[0]!)
    expect(ready()).toBe(1)
    await expect(stateWith(catalog.themes)).toMatchFileSnapshot(STATE)
    await Promise.all(files.map(({ id }) => catalog.loadTheme(id)))
    expect(ready()).toBe(files.length)
    await expect(stateWith(catalog.themes)).toMatchFileSnapshot(STATE)
  })
})
