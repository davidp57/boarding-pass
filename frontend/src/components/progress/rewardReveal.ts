// Animation au franchissement du seuil d'une récompense réelle.
// L'état « débloquée » vient du journal (`computeState`) ; ce module retient seulement, par
// compte et sur l'appareil, les récompenses déjà montrées débloquées, pour n'animer qu'une fois.
// Le seuil franchi pendant une activité s'anime au retour sur l'accueil ou sur Progrès.

import { ref, watch, type Ref } from 'vue'

import { celebrate, useSounds } from '@/components/ui'
import type { RewardState } from '@/core/state'

const KEY = 'boarding-pass-rewards-seen-'

function readSeen(accountId: number): Set<string> | null {
  try {
    const raw = localStorage.getItem(KEY + accountId)
    return raw === null ? null : new Set(JSON.parse(raw) as string[])
  } catch {
    return null
  }
}

function writeSeen(accountId: number, seen: Set<string>): void {
  try {
    localStorage.setItem(KEY + accountId, JSON.stringify([...seen]))
  } catch {
    // localStorage indisponible : l'animation rejouera, rien de plus
  }
}

/**
 * Suit les récompenses débloquées et renvoie celles qui viennent de l'être (à animer).
 * Au tout premier passage sur l'appareil, seules celles débloquées aujourd'hui s'animent.
 */
export function useRewardReveal(
  rewards: Ref<readonly RewardState[] | undefined>,
  accountId: Ref<number | undefined>,
  today: Ref<string | null | undefined>,
): Ref<string[]> {
  const sounds = useSounds()
  const fresh = ref<string[]>([])
  watch(
    [rewards, accountId],
    ([list, id]) => {
      if (!list || id === undefined) return
      const stored = readSeen(id)
      const seen = stored ?? new Set<string>()
      const unlocked = list.filter((r) => r.unlockedOn !== null)
      const news = unlocked.filter(
        (r) => !seen.has(r.id) && (stored !== null || r.unlockedOn === today.value),
      )
      for (const reward of unlocked) seen.add(reward.id)
      // Une récompense retirée du profil sort de la liste, pour qu'elle s'anime si on la recrée
      for (const known of seen) if (!list.some((r) => r.id === known)) seen.delete(known)
      writeSeen(id, seen)
      if (news.length === 0) return
      fresh.value = [...fresh.value, ...news.map((r) => r.id)]
      celebrate('big')
      sounds.play('stamp')
    },
    { immediate: true },
  )
  return fresh
}
