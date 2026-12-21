// Catalogue de test à deux niveaux : le thème Voyage garde son niveau débutant et reçoit un niveau
// intermédiaire, copie du débutant aux identifiants suffixés de `-a2` ; son niveau avancé est retiré.
// Ces tests ne dépendent donc pas du vrai contenu intermédiaire et avancé (lot CONTENU-2).
// Usage, en tête d'un fichier de test :
//   vi.mock('@/content/themes', async (importOriginal) =>
//     (await import('./leveledCatalog')).leveledThemes(await importOriginal()))
import { createCatalog } from '@/content/catalog'
import type { ThemeFile, ThemeLevel } from '@/core/levels'

export const SUFFIX = '-a2'

function renamed(level: ThemeLevel): ThemeLevel {
  const id = <T extends { id: string }>(item: T): T => ({ ...item, id: `${item.id}${SUFFIX}` })
  return {
    ...level,
    words: level.words.map(id) as ThemeLevel['words'],
    dialogues: level.dialogues.map(id),
    missions: level.missions.map((mission) => ({
      ...id(mission),
      ...(mission.dialogueId ? { dialogueId: `${mission.dialogueId}${SUFFIX}` } : {}),
    })),
    chains: (level.chains ?? []).map(id),
    chats: (level.chats ?? []).map(id),
    ...(level.couchMission
      ? {
          couchMission: {
            ...level.couchMission,
            phrases: level.couchMission.phrases.map(
              (p) => `${p}${SUFFIX}`,
            ) as typeof level.couchMission.phrases,
          },
        }
      : {}),
  }
}

/** Les fichiers, le thème `themeId` réduit à son débutant et à un intermédiaire de test. */
export function withIntermediate(
  files: readonly ThemeFile[],
  themeId = 'travel-airport-hotel',
): ThemeFile[] {
  return files.map((file) =>
    file.id === themeId
      ? {
          ...file,
          levels: {
            beginner: file.levels.beginner,
            intermediate: renamed(file.levels.beginner!),
          },
        }
      : file,
  )
}

/** Module `@/content/themes` de remplacement, construit sur les vrais fichiers. */
export function leveledThemes(real: { themes: readonly ThemeFile[] }) {
  return createCatalog(withIntermediate(real.themes))
}
