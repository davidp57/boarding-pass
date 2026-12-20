// Catalogue des thèmes : chaque fichier de content/themes/ est embarqué au build.
// Ajouter un thème = ajouter un fichier JSON, sans toucher au code.
// La CI valide chaque fichier contre le schéma Pydantic (backend/content/schema.py),
// d'où sont aussi générés les types : le contenu est donc sûr à l'exécution.
import type { Theme } from '@/types/generated/theme'

export type { Theme }

const modules = import.meta.glob<Theme>('@content/themes/*.json', {
  eager: true,
  import: 'default',
})

/** Tous les thèmes, triés par identifiant. */
export const themes: readonly Theme[] = Object.values(modules).sort((a, b) =>
  a.id.localeCompare(b.id),
)

const byId = new Map(themes.map((theme) => [theme.id, theme]))

/** Le thème d'identifiant `id`, ou `undefined` s'il n'existe pas (thème retiré du catalogue). */
export function getTheme(id: string): Theme | undefined {
  return byId.get(id)
}
