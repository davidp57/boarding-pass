// Séance en pause du compte connecté, telle qu'elle peut reprendre aujourd'hui.
import { computed, shallowRef, watch } from 'vue'

import { useThemeContent } from '@/components/themes/useThemeContent'
import { getThemeFile } from '@/content/themes'
import { resumeSession, type SavedSession } from '@/core/session'
import { forgetSavedSession, readSavedSession, writeSavedSession } from '@/services/savedSession'
import { useAuthStore } from '@/stores/auth'
import { useGameStore } from '@/stores/game'
import { useProfileStore } from '@/stores/profile'

export function useSavedSession() {
  const auth = useAuthStore()
  const game = useGameStore()
  const profileStore = useProfileStore()

  const account = computed(() => auth.accountKey)
  const stored = shallowRef<SavedSession | null>(null)
  watch(account, (id) => (stored.value = id === undefined ? null : readSavedSession(id)), {
    immediate: true,
  })

  // Savoir ce qui reste jouable demande le contenu : un thème pas encore là passerait pour retiré
  const themeIds = computed(() => stored.value?.plan.steps.map((step) => step.themeId) ?? [])
  useThemeContent(() => themeIds.value)
  // Un thème qui n'est plus à bord ne se joue plus : la reprise ne l'attend pas. Quand le programme
  // du jour est prêt, la séance en pause est donc connue elle aussi, et se protège (`SessionView`)
  const content = useThemeContent(() => {
    const aboard = profileStore.profile?.activeThemes ?? []
    return themeIds.value.filter((id) => aboard.includes(id))
  })

  /**
   * La séance à reprendre, ou `null` : rien en pause, journée finie, thèmes retirés, ou contenu pas
   * encore chargé.
   */
  const saved = computed(() => {
    const profile = profileStore.profile
    if (!stored.value || !profile || game.today === null) return null
    if (content.status.value !== 'ready') return null
    const files = themeIds.value.flatMap((id) => getThemeFile(id, {}) ?? [])
    return resumeSession(stored.value, files, profile, game.today)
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
