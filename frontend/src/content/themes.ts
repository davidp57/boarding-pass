// Catalogue des thèmes : chaque fichier de content/themes/ est embarqué au build.
// Ajouter un thème = ajouter un fichier JSON, sans toucher au code.
// La CI valide chaque fichier contre le schéma Pydantic (backend/content/schema.py),
// d'où sont aussi générés les types : le contenu est donc sûr à l'exécution.
// Un fichier porte un bloc par niveau (schéma v2) ; voir `core/levels.ts` et `catalog.ts`.
import type { Theme, ThemeFile } from '@/core/levels'

import { createCatalog } from './catalog'

export type { Theme, ThemeFile }

const modules = import.meta.glob<ThemeFile>('@content/themes/*.json', {
  eager: true,
  import: 'default',
})

export const {
  themes,
  getThemeFile,
  getTheme,
  getAllLevels,
  usesCallsign,
  everyLevel,
  levelOfWord,
} = createCatalog(Object.values(modules))
