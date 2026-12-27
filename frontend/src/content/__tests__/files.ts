// Les vrais fichiers de content/themes/, entiers, pour les tests du contenu : l'app, elle, n'en a
// que le sommaire avant de les ouvrir.
import { fillCallsign, resolveFlight } from '@/core/callsign'
import { levelsOf, themeAt, type Theme, type ThemeFile } from '@/core/levels'

export const files: readonly ThemeFile[] = Object.values(
  import.meta.glob<ThemeFile>('@content/themes/*.json', { eager: true, import: 'default' }),
)
  .map((file) => fillCallsign(file, resolveFlight()))
  .sort((a, b) => a.id.localeCompare(b.id))

/** Chaque niveau écrit de chaque thème, sous l'indicatif par défaut. */
export const everyLevel: readonly Theme[] = files.flatMap((file) =>
  levelsOf(file).map((level) => themeAt(file, level)!),
)
