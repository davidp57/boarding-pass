// Réglages du profil. Chaque changement s'enregistre tout de suite sur l'appareil et part au
// serveur dès que possible (`useProfileStore().save`) : pas de bouton « Enregistrer ».
import { computed } from 'vue'

import { toast } from '@/components/ui/toasts'
import type { Profile } from '@/services/api'
import { useProfileStore, type ProfileChanges } from '@/stores/profile'

export function useProfileSettings() {
  const store = useProfileStore()
  const profile = computed(() => store.profile)

  async function save(changes: ProfileChanges): Promise<void> {
    try {
      await store.save(changes)
    } catch {
      toast("Ce réglage n'a pas pu être enregistré. Réessaie.", { tone: 'bad' })
    }
  }

  /** Champ lié au profil : lit la valeur du profil, écrit par `save`. */
  function bind<K extends keyof ProfileChanges>(key: K, fallback: Profile[K]) {
    return computed<Profile[K]>({
      get: () => (profile.value?.[key] as Profile[K] | undefined) ?? fallback,
      set: (value) => void save({ [key]: value } as ProfileChanges),
    })
  }

  return { profile, save, bind }
}
