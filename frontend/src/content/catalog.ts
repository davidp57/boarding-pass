// Catalogue construit depuis une liste de fichiers de thèmes : `themes.ts` le construit avec les
// fichiers de content/themes/, les tests avec un catalogue à eux (un niveau intermédiaire, par
// exemple, avant que le contenu n'en ait).
// C'est ici, et nulle part ailleurs, que `{callsign}` devient le nom de la patrouille choisie : tout
// ce que rend le catalogue est déjà rempli, pour l'affichage, la voix et le comparateur.
import {
  fillCallsign,
  hasCallsign,
  resolveFlight,
  type CallsignChoice,
  type Flight,
} from '@/core/callsign'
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
  const raw = new Map(files.map((file) => [file.id, file]))
  const marked = new Set(files.filter(hasCallsign).map((file) => file.id))
  // Un même objet pour un même choix : les vues comparent et gardent ce qu'on leur rend
  const filled = new Map<string, ThemeFile>()

  function fileFor(id: string, flight: Flight): ThemeFile | undefined {
    const file = raw.get(id)
    if (!file || !marked.has(id)) return file
    const key = `${id}/${flight.id}`
    if (!filled.has(key)) filled.set(key, fillCallsign(file, flight))
    return filled.get(key)
  }

  /**
   * Tous les fichiers de thèmes, triés par identifiant, sous l'indicatif par défaut : pour les
   * identifiants, les titres et les missions. Un texte à montrer ou à dire se lit par
   * `getThemeFile`, `getTheme` ou `getAllLevels`, qui prennent l'indicatif du profil.
   */
  const themes: readonly ThemeFile[] = [...raw.keys()]
    .sort((a, b) => a.localeCompare(b))
    .map((id) => fileFor(id, resolveFlight())!)
  const wordLevels = new Map(
    themes.flatMap((file) =>
      levelsOf(file).flatMap((level) =>
        file.levels[level]!.words.map((word) => [`${file.id}/${word.id}`, level] as const),
      ),
    ),
  )

  return {
    themes,

    /**
     * Le fichier du thème `id`, sous l'indicatif de `choice` (le profil), ou `undefined` s'il
     * n'existe pas (thème retiré du catalogue).
     */
    getThemeFile(id: string, choice: CallsignChoice): ThemeFile | undefined {
      return fileFor(id, resolveFlight(choice.callsign))
    },

    /** Le thème `id` dit-il l'indicatif de l'apprenant ? */
    usesCallsign(id: string): boolean {
      return marked.has(id)
    },

    /**
     * Le thème `id` vu à un niveau : `level` s'il est donné, sinon le niveau joué pour `choice`
     * (le profil). `undefined` pour un thème inconnu ou un niveau pas écrit.
     */
    getTheme(id: string, choice: LevelChoice & CallsignChoice, level?: LevelId): Theme | undefined {
      const file = fileFor(id, resolveFlight(choice.callsign))
      if (!file) return undefined
      const shown = level ?? playLevel(file, choice)
      return shown ? themeAt(file, shown) : undefined
    },

    /** Tous les niveaux du thème `id` mis bout à bout, pour retrouver un mot ou un dialogue. */
    getAllLevels(id: string, choice: CallsignChoice): Theme | undefined {
      const file = fileFor(id, resolveFlight(choice.callsign))
      return file ? allLevels(file) : undefined
    },

    /** Chaque niveau écrit de chaque thème, sous l'indicatif par défaut : pour vérifier le contenu. */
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
