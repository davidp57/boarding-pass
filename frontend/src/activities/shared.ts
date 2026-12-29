// Outils communs aux activités : traductions accordées au genre du profil, enregistrement
// des événements dans le journal, retour joyeux.

import { computed } from 'vue'

import { celebrate } from '@/components/ui/confetti'
import { levelOfWord } from '@/content/themes'
import type { LevelId, Theme } from '@/core/levels'
import { useSounds } from '@/components/ui/sounds'
import { toast } from '@/components/ui/toasts'
import type { EventType, PayloadByType } from '@/core/events'
import { accorder, type Genre } from '@/core/state'
import { useGameStore } from '@/stores/game'
import { useProfileStore } from '@/stores/profile'

/** Ce qu'une activité rend à la fin : de quoi composer le petit bilan. */
export interface ActivityResult {
  /** Phrase courte du bilan, par exemple « 5 mots dits ». */
  summary: string
  /** Mots ratés d'un quiz, réponses données comprises : le bilan propose de les revoir. */
  missed?: string[]
  /** L'activité reste à faire, et pourquoi : le bilan ne félicite pas et ne tamponne rien. */
  unfinished?: string
}

export function useActivity() {
  const profile = useProfileStore()
  const game = useGameStore()
  const sounds = useSounds()
  const genre = computed<Genre>(() => profile.profile?.genre ?? 'neutre')

  /** Texte français accordé au genre du profil (`{masculin|féminin|neutre}`). */
  function fr(text: string): string {
    return accorder(text, genre.value)
  }

  /** Écrit l'événement dans le journal ; un échec n'arrête pas l'activité. */
  async function record<T extends EventType>(type: T, payload: PayloadByType[T]): Promise<void> {
    try {
      await game.record(type, payload)
    } catch (error) {
      console.warn(`Événement ${type} non enregistré`, error)
      toast("Ta progression n'a pas pu être enregistrée.", { tone: 'bad' })
    }
  }

  /** Une réussite : confettis légers (le son vient du micro ou de l'appel `sounds`). */
  function cheer(): void {
    celebrate('small')
  }

  /** Fin d'activité : son de gain et grande gerbe. */
  function finale(): void {
    sounds.play('xp')
    celebrate('big')
  }

  return { fr, record, cheer, finale, sounds }
}

/**
 * Niveau qui règle l'affichage de la prononciation d'un mot : celui du mot dans son thème (une
 * révision mêle les niveaux), à défaut celui du thème joué.
 */
export function pronLevel(theme: Pick<Theme, 'id' | 'level'>, wordId: string): LevelId {
  return levelOfWord(theme.id, wordId) ?? theme.level
}
