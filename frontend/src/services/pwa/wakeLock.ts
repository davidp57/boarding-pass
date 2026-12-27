// Écran maintenu allumé (API Screen Wake Lock) pendant une séance ou une activité : un téléphone qui
// se met en veille coupe l'écoute en plein milieu. Le verrou se relâche quand la page passe en
// arrière-plan, et il est redemandé au retour. Sans l'API (vieux Safari), le statut reste
// `unsupported` et rien d'autre ne change.

import { onScopeDispose, ref, watch } from 'vue'

export type WakeStatus = 'off' | 'on' | 'unsupported'

interface Sentinel {
  release(): Promise<void>
  addEventListener(type: 'release', listener: () => void): void
}

interface WakeLockApi {
  request(type: 'screen'): Promise<Sentinel>
}

function api(): WakeLockApi | null {
  return (navigator as Navigator & { wakeLock?: WakeLockApi }).wakeLock ?? null
}

export function useWakeLock() {
  const status = ref<WakeStatus>(api() ? 'off' : 'unsupported')
  let sentinel: Sentinel | null = null
  let wanted = false
  // Une demande à la fois : deux demandes qui se croisent laisseraient un verrou hors de toute prise
  let requesting = false
  // Demandé encore pendant cette demande (page revenue au premier plan) : à refaire si elle échoue
  let again = false

  async function request(): Promise<void> {
    const wakeLock = api()
    if (!wakeLock || sentinel) return
    if (requesting) {
      again = true
      return
    }
    requesting = true
    again = false
    try {
      const lock = await wakeLock.request('screen')
      if (!wanted || document.visibilityState === 'hidden') {
        await lock.release()
        return
      }
      sentinel = lock
      status.value = 'on'
      lock.addEventListener('release', () => {
        if (sentinel !== lock) return
        sentinel = null
        status.value = 'off'
      })
    } catch {
      // Refus du navigateur (économie d'énergie, page cachée) : l'activité continue sans
      status.value = 'off'
    } finally {
      requesting = false
    }
    if (again && wanted && !sentinel && document.visibilityState === 'visible') await request()
  }

  function drop(): void {
    const lock = sentinel
    sentinel = null
    if (lock) void lock.release().catch(() => undefined)
    if (status.value === 'on') status.value = 'off'
  }

  function onVisibility(): void {
    if (document.visibilityState === 'hidden') drop()
    else if (wanted) void request()
  }

  /** Garde l'écran allumé jusqu'à `release`, y compris après un passage en arrière-plan. */
  async function acquire(): Promise<void> {
    if (!wanted) document.addEventListener('visibilitychange', onVisibility)
    wanted = true
    await request()
  }

  function release(): void {
    wanted = false
    document.removeEventListener('visibilitychange', onVisibility)
    drop()
  }

  onScopeDispose(release)

  return { status, acquire, release }
}

/** Garde l'écran allumé tant que `active` est vrai, et jusqu'au démontage de la page au plus. */
export function useScreenAwake(active: () => boolean): void {
  const lock = useWakeLock()
  watch(active, (value) => (value ? void lock.acquire() : lock.release()), { immediate: true })
}
