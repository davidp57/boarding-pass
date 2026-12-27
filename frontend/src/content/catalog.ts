// Catalogue des thèmes : leur sommaire, toujours là, et leur contenu, chargé à la demande.
// `themes.ts` le construit avec les thèmes de content/themes/ ; les tests, avec des fichiers à eux
// (un niveau intermédiaire, par exemple, avant que le contenu n'en ait), chargés d'avance.
// C'est ici, et nulle part ailleurs, que `{callsign}` devient le nom de la patrouille choisie : tout
// ce que rend le catalogue est déjà rempli, pour l'affichage, la voix et le comparateur.
import { shallowReactive } from 'vue'

import { fillCallsign, resolveFlight, type CallsignChoice, type Flight } from '@/core/callsign'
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

import { summarize, type ThemeSummary } from './summary'

/** `unknown` : le thème n'est pas, ou plus, au catalogue. */
export type ThemeStatus = 'unknown' | 'loading' | 'failed' | 'ready'

export interface CatalogSource {
  summaries: readonly ThemeSummary[]
  load: (id: string) => Promise<ThemeFile>
}

export function createCatalog(
  files: readonly ThemeFile[],
  { summaries, load }: CatalogSource = {
    summaries: files.map(summarize),
    load: (id) => Promise.reject(new Error(`Thème inconnu : ${id}`)),
  },
) {
  // Réactifs : un écran qui lit un thème absent se redessine quand il arrive
  const raw = shallowReactive(new Map(files.map((file) => [file.id, file])))
  const failed = shallowReactive(new Set<string>())
  const pending = new Map<string, Promise<void>>()
  // Un même objet pour un même choix : les vues comparent et gardent ce qu'on leur rend
  const filled = new Map<string, ThemeFile>()

  /**
   * Le sommaire de tous les thèmes, triés par identifiant, sous l'indicatif par défaut : pour les
   * identifiants, les titres et les missions. Un texte à montrer ou à dire se lit par
   * `getThemeFile`, `getTheme` ou `getAllLevels`, qui prennent l'indicatif du profil.
   */
  const themes: readonly ThemeSummary[] = summaries
    .map((theme) => (theme.callsign ? fillCallsign(theme, resolveFlight()) : theme))
    .sort((a, b) => a.id.localeCompare(b.id))
  const byId = new Map(themes.map((theme) => [theme.id, theme]))
  const wordLevels = new Map(
    themes.flatMap((theme) =>
      levelsOf(theme).flatMap((level) =>
        theme.levels[level]!.words.map((word) => [`${theme.id}/${word.id}`, level] as const),
      ),
    ),
  )

  function fileFor(id: string, flight: Flight): ThemeFile | undefined {
    const file = raw.get(id)
    if (!file || !byId.get(id)?.callsign) return file
    const key = `${id}/${flight.id}`
    if (!filled.has(key)) filled.set(key, fillCallsign(file, flight))
    return filled.get(key)
  }

  return {
    themes,

    /** Le sommaire du thème `id`, chargé ou non ; `undefined` s'il a quitté le catalogue. */
    getSummary(id: string): ThemeSummary | undefined {
      return byId.get(id)
    },

    /** Où en est le contenu du thème `id` ; `loading` aussi avant qu'on le demande. */
    themeStatus(id: string): ThemeStatus {
      if (!byId.has(id)) return 'unknown'
      if (raw.has(id)) return 'ready'
      return failed.has(id) ? 'failed' : 'loading'
    },

    /**
     * Charge le contenu du thème `id`, une seule fois ; après un échec, l'appel suivant réessaie.
     * Ne rejette jamais : `themeStatus` dit comment ça s'est passé.
     */
    loadTheme(id: string): Promise<void> {
      if (!byId.has(id) || raw.has(id)) return Promise.resolve()
      let loading = pending.get(id)
      if (!loading) {
        failed.delete(id)
        loading = load(id)
          .then(
            (file) => void raw.set(id, file),
            (error: unknown) => {
              console.warn(`Thème ${id} non chargé`, error)
              failed.add(id)
            },
          )
          .finally(() => pending.delete(id))
        pending.set(id, loading)
      }
      return loading
    },

    /**
     * Le fichier du thème `id`, sous l'indicatif de `choice` (le profil), ou `undefined` s'il
     * n'existe pas (thème retiré du catalogue) ou n'est pas encore chargé (`themeStatus`).
     */
    getThemeFile(id: string, choice: CallsignChoice): ThemeFile | undefined {
      return fileFor(id, resolveFlight(choice.callsign))
    },

    /** Le thème `id` dit-il l'indicatif de l'apprenant ? */
    usesCallsign(id: string): boolean {
      return byId.get(id)?.callsign ?? false
    },

    /**
     * Le thème `id` vu à un niveau : `level` s'il est donné, sinon le niveau joué pour `choice`
     * (le profil). `undefined` pour un thème inconnu ou pas chargé, ou un niveau pas écrit.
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

    /** Niveau du mot `wordId` du thème `themeId`, ou `undefined` s'il a quitté le catalogue. */
    levelOfWord(themeId: string, wordId: string): LevelId | undefined {
      return wordLevels.get(`${themeId}/${wordId}`)
    },
  }
}

export type Catalog = ReturnType<typeof createCatalog>
