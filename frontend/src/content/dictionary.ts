// Dictionnaire (content/vocabulary.json) : un morceau à part du bundle, chargé à la demande par
// l'exercice et par les progrès. Le service worker le précache : il reste lisible hors ligne.
import { shallowRef } from 'vue'

import type { VocabularyWord } from '@/core/dictionary'
import type { Vocabulary } from '@/types/generated/vocabulary'

const files = import.meta.glob<Vocabulary>('@content/vocabulary.json', { import: 'default' })

/** Mots du dictionnaire ; `null` tant qu'il n'est pas chargé. */
export const dictionaryWords = shallowRef<readonly VocabularyWord[] | null>(null)

let pending: Promise<readonly VocabularyWord[]> | null = null

/** Charge le dictionnaire une seule fois ; après un échec, l'appel suivant réessaie. */
export function loadDictionary(): Promise<readonly VocabularyWord[]> {
  pending ??= Object.values(files)[0]!().then(
    ({ words }) => (dictionaryWords.value = words),
    (error: unknown) => {
      pending = null
      throw error
    },
  )
  return pending
}
