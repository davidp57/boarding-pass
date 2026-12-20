// Accord des textes français selon le genre du profil (voir docs/architecture.md,
// « Schéma d'un thème ») : chaque groupe `{masculin|féminin|neutre}` devient une forme.

export type Genre = 'm' | 'f' | 'neutre'

const GROUP = /\{([^{}|]+)\|([^{}|]+)\|([^{}|]+)\}/g

/** Remplace chaque groupe `{m|f|n}` par la forme du genre ; un texte sans groupe est rendu tel quel. */
export function accorder(texte: string, genre: Genre): string {
  return texte.replace(GROUP, (_, m: string, f: string, neutre: string) =>
    genre === 'm' ? m : genre === 'f' ? f : neutre,
  )
}
