// Profil du compte : réglages, thèmes actifs, récompenses (voir docs/api.md, « Profil »).
// Le dernier qui écrit gagne, selon `updatedAt`. Le profil est gardé dans IndexedDB : l'app
// s'ouvre hors ligne avec le dernier profil connu, et une modification faite hors ligne part
// au retour du réseau.

import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { isTransient, profileApi, type Profile } from '@/services/api'
import { localIsoTimestamp, openUserDb, type UserDb } from '@/services/sync'

const CACHE_KEY = 'profile'

interface CachedProfile {
  profile: Profile
  /** Modifié sur l'appareil, pas encore confirmé par le serveur. */
  dirty: boolean
}

export type ProfileChanges = Partial<Omit<Profile, 'updatedAt'>>

export const useProfileStore = defineStore('profile', () => {
  const profile = ref<Profile | null>(null)
  /** Une modification attend d'être envoyée au serveur. */
  const dirty = ref(false)
  /** Le serveur a répondu depuis l'ouverture : le profil n'est pas un simple cache. */
  const confirmed = ref(false)

  /**
   * Profil jamais modifié, d'après le serveur (`updatedAt` à sa valeur d'origine, 1970) : c'est un
   * compte neuf, et le parcours d'accueil l'attend. Faux tant que le serveur n'a pas répondu.
   */
  const untouched = computed(
    () =>
      confirmed.value &&
      !dirty.value &&
      profile.value !== null &&
      Date.parse(profile.value.updatedAt) <= 0,
  )

  let db: UserDb | null = null
  // Numéro d'ouverture : une fermeture pendant `open` l'invalide
  let session = 0

  async function writeCache(): Promise<void> {
    if (!db || !profile.value) return
    const cached: CachedProfile = { profile: profile.value, dirty: dirty.value }
    // Copie sans proxy réactif : IndexedDB clone la valeur
    await db.put('meta', JSON.parse(JSON.stringify(cached)), CACHE_KEY)
  }

  function handleOnline(): void {
    if (dirty.value) void push()
  }

  /** Ouvre le profil du compte (`dbName` : sa base locale) : le cache d'abord, puis le serveur s'il répond. */
  async function open(dbName: string): Promise<void> {
    // `close` incrémente `session` avant sa première attente : le numéro se lit juste après
    const closing = close()
    const mine = session
    await closing
    const opened = await openUserDb(dbName)
    if (mine !== session) {
      // Fermé pendant l'ouverture (401 pendant le démarrage) : on n'ouvre rien
      opened.close()
      return
    }
    db = opened
    const cached = (await db.get('meta', CACHE_KEY)) as CachedProfile | undefined
    if (mine !== session) return
    if (cached) {
      profile.value = cached.profile
      dirty.value = cached.dirty
    }
    window.addEventListener('online', handleOnline)
    await refresh()
  }

  async function close(): Promise<void> {
    session += 1
    window.removeEventListener('online', handleOnline)
    db?.close()
    db = null
    profile.value = null
    dirty.value = false
    confirmed.value = false
  }

  /** Relit le profil du serveur ; envoie d'abord une modification en attente. Silencieux hors ligne. */
  async function refresh(): Promise<void> {
    if (dirty.value) return push()
    const mine = session
    try {
      const fetched = await profileApi.get()
      if (mine !== session) return
      // Modifié sur l'appareil pendant la lecture : la modification locale part d'abord
      if (dirty.value) return push()
      profile.value = fetched
      confirmed.value = true
      await writeCache()
    } catch (error) {
      // Serveur injoignable ou indisponible : on garde le profil en cache
      if (!isTransient(error)) throw error
    }
  }

  /** Modifie le profil sur l'appareil tout de suite, puis l'envoie au serveur. */
  async function save(changes: ProfileChanges): Promise<void> {
    if (!profile.value) throw new Error('Profil pas encore chargé')
    profile.value = { ...profile.value, ...changes, updatedAt: localIsoTimestamp() }
    dirty.value = true
    await writeCache()
    await push()
  }

  /** Envoie le profil local ; la réponse du serveur fait foi (elle peut être plus récente). */
  async function push(): Promise<void> {
    const sent = profile.value
    if (!sent) return
    const mine = session
    try {
      const saved = await profileApi.put(sent)
      // Session fermée, ou modification faite pendant l'envoi (elle reste à envoyer)
      if (mine !== session || profile.value?.updatedAt !== sent.updatedAt) return
      profile.value = saved
      dirty.value = false
      confirmed.value = true
      await writeCache()
    } catch (error) {
      // Hors ligne ou serveur indisponible : on réessaiera au retour du réseau
      if (!isTransient(error)) throw error
    }
  }

  return { profile, dirty, untouched, open, close, refresh, save }
})
