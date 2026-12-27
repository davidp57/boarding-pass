// Mettre un thème à bord ou l'en retirer, depuis la page du thème ou les réglages. Les séances et
// les missions piochent dans les thèmes à bord ; la progression d'un thème retiré reste.
import { computed } from 'vue'

import { toast } from '@/components/ui/toasts'
import { useProfileStore } from '@/stores/profile'

export type BoardingChange = 'boarded' | 'removed'

export function useBoarding() {
  const store = useProfileStore()
  const active = computed(() => store.profile?.activeThemes ?? [])

  /**
   * Bascule le thème `id`. Rend ce qui a changé, ou `null` : le dernier thème reste à bord, sinon
   * les séances n'ont plus rien à proposer. N'attend pas le serveur, le profil change tout de suite.
   */
  function toggle(id: string): BoardingChange | null {
    if (!store.profile) return null
    const aboard = active.value.includes(id)
    if (aboard && active.value.length === 1) {
      toast('Garde au moins un thème à bord.', { tone: 'info' })
      return null
    }
    const activeThemes = aboard ? active.value.filter((t) => t !== id) : [...active.value, id]
    store.save({ activeThemes }).catch(() => {
      toast("Ce réglage n'a pas pu être enregistré. Réessaie.", { tone: 'bad' })
    })
    return aboard ? 'removed' : 'boarded'
  }

  return { active, toggle }
}
