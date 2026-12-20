// Écran maintenu allumé (API Screen Wake Lock) : la carte de la mission canapé reste lisible
// pendant toute l'activité. Le navigateur relâche le verrou quand la page passe en arrière-plan :
// il est redemandé au retour. Sans l'API (Firefox, vieux Safari), le statut reste `off`.

import { onScopeDispose, ref } from 'vue'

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

  async function request(): Promise<void> {
    const wakeLock = api()
    if (!wakeLock || sentinel) return
    try {
      const lock = await wakeLock.request('screen')
      if (!wanted) {
        await lock.release()
        return
      }
      sentinel = lock
      status.value = 'on'
      lock.addEventListener('release', () => {
        if (sentinel === lock) sentinel = null
        status.value = 'off'
      })
    } catch {
      // Refus du navigateur (économie d'énergie, page cachée) : la carte reste lisible sans
      status.value = 'off'
    }
  }

  function onVisible(): void {
    if (wanted && document.visibilityState === 'visible') void request()
  }

  /** Garde l'écran allumé jusqu'à `release`, y compris après un passage en arrière-plan. */
  async function acquire(): Promise<void> {
    if (!wanted) document.addEventListener('visibilitychange', onVisible)
    wanted = true
    await request()
  }

  function release(): void {
    wanted = false
    document.removeEventListener('visibilitychange', onVisible)
    const lock = sentinel
    sentinel = null
    if (lock) void lock.release().catch(() => undefined)
    if (status.value === 'on') status.value = 'off'
  }

  onScopeDispose(release)

  return { status, acquire, release }
}
