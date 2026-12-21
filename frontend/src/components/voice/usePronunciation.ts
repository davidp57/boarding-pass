// Exigence de prononciation du profil (voir docs/architecture.md, « Vérification vocale ») :
// le seuil que le micro et les juges des activités appliquent.

import { computed, type ComputedRef } from 'vue'

import { resolveStrictness, THRESHOLDS, type Strictness } from '@/core/match'
import { useProfileStore } from '@/stores/profile'

export function usePronunciation(): {
  strictness: ComputedRef<Strictness>
  threshold: ComputedRef<number>
} {
  const profile = useProfileStore()
  const strictness = computed(() =>
    resolveStrictness(profile.profile?.pronunciation, profile.profile?.level),
  )
  return { strictness, threshold: computed(() => THRESHOLDS[strictness.value]) }
}
