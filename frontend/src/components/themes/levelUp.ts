// Propositions de monter de niveau (BIZ-024), branchées sur les stores : la règle vit dans
// `core/mastery.ts`. Accepter monte le thème ou le profil ; refuser note la clé du refus dans le
// profil, et la proposition ne revient qu'au niveau suivant.
import { computed, type ComputedRef } from 'vue'

import { toast } from '@/components/ui/toasts'
import { getThemeFile, themes } from '@/content/themes'
import { LEVEL_LABELS } from '@/core/levels'
import { dialoguesDone, levelUpKey, levelUpOffer, type LevelUpOffer } from '@/core/mastery'
import { useGameStore } from '@/stores/game'
import { useProfileStore } from '@/stores/profile'

export function useLevelUps() {
  const game = useGameStore()
  const profileStore = useProfileStore()

  const done = computed(() => dialoguesDone(game.events))

  /** Proposition pour le thème `themeId`, ou `null`. */
  function offerFor(themeId: string): LevelUpOffer | null {
    const profile = profileStore.profile
    const file = getThemeFile(themeId, profile ?? {})
    const words = game.state?.words
    if (!profile || !file || !words) return null
    return levelUpOffer(file, profile, words, done.value)
  }

  /** Propositions pour les thèmes à bord, dans l'ordre du catalogue. */
  const activeOffers: ComputedRef<LevelUpOffer[]> = computed(() => {
    const active = new Set(profileStore.profile?.activeThemes ?? [])
    return themes.flatMap((file) => {
      if (!active.has(file.id)) return []
      const offer = offerFor(file.id)
      return offer ? [offer] : []
    })
  })

  async function acceptTheme(offer: LevelUpOffer): Promise<void> {
    const current = profileStore.profile?.themeLevels ?? {}
    await profileStore.save({ themeLevels: { ...current, [offer.themeId]: offer.to } })
    const title = getThemeFile(offer.themeId, {})?.title ?? offer.themeId
    toast(`${title} passe en ${LEVEL_LABELS[offer.to].toLowerCase()}.`, { tone: 'ok' })
  }

  async function acceptProfile(offer: LevelUpOffer): Promise<void> {
    await profileStore.save({ level: offer.to })
    toast(`Ton niveau passe en ${LEVEL_LABELS[offer.to].toLowerCase()}.`, { tone: 'ok' })
  }

  async function dismiss(offer: LevelUpOffer): Promise<void> {
    const current = profileStore.profile?.dismissedLevelUps ?? []
    const key = levelUpKey(offer.themeId, offer.from)
    if (current.includes(key)) return
    await profileStore.save({ dismissedLevelUps: [...current, key] })
  }

  return { offerFor, activeOffers, acceptTheme, acceptProfile, dismiss }
}
