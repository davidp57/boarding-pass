// Séance en pause du compte connecté, telle qu'elle peut reprendre aujourd'hui.
import { computed, shallowRef, watch } from 'vue'

import { themes } from '@/content/themes'
import { resumeSession, type SavedSession } from '@/core/session'
import { forgetSavedSession, readSavedSession, writeSavedSession } from '@/services/savedSession'
import { useAuthStore } from '@/stores/auth'
import { useGameStore } from '@/stores/game'
import { useProfileStore } from '@/stores/profile'

export function useSavedSession() {
  const auth = useAuthStore()
  const game = useGameStore()
  const profileStore = useProfileStore()

  // La clé du compte ; quand `Account.publicId` existera, le prendre ici, et nulle part ailleurs
  const account = computed(() => auth.account?.id)
  const stored = shallowRef<SavedSession | null>(null)
  watch(account, (id) => (stored.value = id === undefined ? null : readSavedSession(id)), {
    immediate: true,
  })

  /** La séance à reprendre, ou `null` : rien en pause, journée finie, thèmes retirés. */
  const saved = computed(() => {
    const profile = profileStore.profile
    if (!stored.value || !profile || game.today === null) return null
    return resumeSession(stored.value, themes, profile, game.today)
  })

  function save(session: SavedSession): void {
    if (account.value !== undefined) writeSavedSession(account.value, session)
  }

  function forget(): void {
    if (account.value !== undefined) forgetSavedSession(account.value)
    stored.value = null
  }

  return { saved, save, forget }
}
