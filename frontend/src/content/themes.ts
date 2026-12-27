// Catalogue des thèmes : ajouter un thème = ajouter un fichier JSON, sans toucher au code.
// Le sommaire de tous les thèmes est dans le fichier d'entrée ; le contenu d'un thème, avec l'index
// de ses fichiers audio, est un morceau à part, chargé par `loadTheme` (découpe : `vite/content.ts`).
// Le service worker précache tous les morceaux : chaque thème s'ouvre donc hors ligne.
// La CI valide chaque fichier contre le schéma Pydantic (backend/content/schema.py),
// d'où sont aussi générés les types : le contenu est donc sûr à l'exécution.
// Un fichier porte un bloc par niveau (schéma v2) ; voir `core/levels.ts` et `catalog.ts`.
import { loaders, summaries } from 'virtual:themes'

import type { Theme, ThemeFile } from '@/core/levels'
import { addAudioIndex } from '@/services/voice/audio'

import { createCatalog } from './catalog'

export type { ThemeSummary } from './summary'
export type { Theme, ThemeFile }

export const {
  themes,
  getSummary,
  getThemeFile,
  getTheme,
  getAllLevels,
  usesCallsign,
  levelOfWord,
  themeStatus,
  loadTheme,
} = createCatalog([], {
  summaries,
  async load(id) {
    const { file, audio } = await loaders[id]!()
    addAudioIndex(audio)
    return file
  },
})
