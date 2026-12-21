// Catalogue construit depuis une liste de fichiers de thèmes : `themes.ts` le construit avec les
// fichiers de content/themes/, les tests avec un catalogue à eux (un niveau intermédiaire, par
// exemple, avant que le contenu n'en ait).
import {
  allLevels,
  levelsOf,
  playLevel,
  themeAt,
  type LevelChoice,
  type LevelId,
  type Theme,
  type ThemeFile,
} from '@/core/levels'

export function createCatalog(files: readonly ThemeFile[]) {
  /** Tous les fichiers de thèmes, triés par identifiant. */
  const themes: readonly ThemeFile[] = [...files].sort((a, b) => a.id.localeCompare(b.id))
  const byId = new Map(themes.map((theme) => [theme.id, theme]))
  const wordLevels = new Map(
    themes.flatMap((file) =>
      levelsOf(file).flatMap((level) =>
        file.levels[level]!.words.map((word) => [`${file.id}/${word.id}`, level] as const),
      ),
    ),
  )

  return {
    themes,

    /** Le fichier du thème `id`, ou `undefined` s'il n'existe pas (thème retiré du catalogue). */
    getThemeFile(id: string): ThemeFile | undefined {
      return byId.get(id)
    },

    /**
     * Le thème `id` vu à un niveau : `level` s'il est donné, sinon le niveau joué pour `choice`
     * (le profil). `undefined` pour un thème inconnu ou un niveau pas écrit.
     */
    getTheme(id: string, choice: LevelChoice = {}, level?: LevelId): Theme | undefined {
      const file = byId.get(id)
      if (!file) return undefined
      const shown = level ?? playLevel(file, choice)
      return shown ? themeAt(file, shown) : undefined
    },

    /** Tous les niveaux du thème `id` mis bout à bout, pour retrouver un mot ou un dialogue. */
    getAllLevels(id: string): Theme | undefined {
      const file = byId.get(id)
      return file ? allLevels(file) : undefined
    },

    /** Chaque niveau écrit de chaque thème : pour vérifier le contenu niveau par niveau. */
    everyLevel: themes.flatMap((file) =>
      levelsOf(file).map((level) => themeAt(file, level)!),
    ) as readonly Theme[],

    /** Niveau du mot `wordId` du thème `themeId`, ou `undefined` s'il a quitté le catalogue. */
    levelOfWord(themeId: string, wordId: string): LevelId | undefined {
      return wordLevels.get(`${themeId}/${wordId}`)
    },
  }
}

export type Catalog = ReturnType<typeof createCatalog>
