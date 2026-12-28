// XP gagnée pendant une activité lancée seule (`/play`, dictionnaire).
// Le journal peut finir de se charger après l'ouverture de l'écran (lien direct, rechargement) :
// l'XP de départ se recalcule donc à la fin, sur les événements antérieurs au lancement.
import { ref } from 'vue'

import { themes } from '@/content/themes'
import { computeState } from '@/core/state'
import { useAuthStore } from '@/stores/auth'
import { useGameStore } from '@/stores/game'
import { useProfileStore } from '@/stores/profile'

export function useXpGain() {
  const game = useGameStore()
  const auth = useAuthStore()
  const profileStore = useProfileStore()

  let startedAt = Date.now()
  /** XP gagnée, connue à la fin ; `null` avant, ou sans profil. */
  const gained = ref<number | null>(null)

  function xpBefore(instant: number): number | null {
    const profile = profileStore.profile
    const account = auth.account
    if (!profile || !account || game.today === null) return null
    const before = game.events.filter((event) => Date.parse(event.ts) < instant)
    return computeState(before, { ...profile, id: String(account.id) }, themes, game.today).xp.total
  }

  /** L'activité commence (ou recommence). */
  function start(): void {
    gained.value = null
    startedAt = Date.now()
  }

  /** L'activité est finie : calcule `gained`. */
  function finish(): void {
    const now = game.state?.xp.total
    const then = xpBefore(startedAt)
    gained.value = now === undefined || then === null ? null : now - then
  }

  return { gained, start, finish }
}
