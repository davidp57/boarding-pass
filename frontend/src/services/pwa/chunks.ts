// Morceaux de l'app introuvables : réseau coupé avant que le service worker ait tout rangé, ou
// serveur mis à jour pendant que l'app est ouverte (le nom d'un morceau suit son contenu, l'ancien
// n'existe plus). Dans le second cas, seul un rechargement donne les nouveaux noms.
import { getCurrentScope, onScopeDispose, ref } from 'vue'
import type { Router } from 'vue-router'

/** L'écran demandé n'a pas pu se charger, et aucun autre n'est affiché : `App.vue` le dit. */
export const screenLost = ref(false)

/** Deux rechargements automatiques plus proches que ça : recharger ne sert à rien. */
const RELOAD_GAP_MS = 60_000
const RELOAD_KEY = 'boarding-pass-chunk-reload'

/** Le serveur répond : `/api/` ne passe jamais par le cache du service worker. */
async function serverReachable(): Promise<boolean> {
  try {
    const signal = AbortSignal.timeout(5000)
    return (await fetch('/api/health', { cache: 'no-store', signal })).ok
  } catch {
    return false
  }
}

/** Pour les tests : jsdom ne sait pas naviguer. */
export const page = {
  open: (path: string) => {
    const { pathname, search } = window.location
    window.location.assign(path)
    // Vers la page déjà affichée, une adresse avec `#` ne recharge rien
    if (path.split('#')[0] === pathname + search) window.location.reload()
  },
  reload: () => window.location.reload(),
}

/**
 * Bouton « Réessayer » d'un contenu. `attempt` retente le chargement et dit s'il a réussi. Sinon,
 * et si le serveur répond, la page se recharge : son morceau n'existe plus, ou Safari a retenu
 * l'échec et ne redemandera pas le fichier. Un écran quitté entre-temps ne recharge rien : ce serait
 * couper l'activité commencée depuis.
 */
export function useRetry(attempt: () => Promise<boolean>): () => Promise<void> {
  let left = false
  if (getCurrentScope()) onScopeDispose(() => (left = true))
  return async () => {
    if (await attempt()) return
    if ((await serverReachable()) && !left) page.reload()
  }
}

function reloadedLately(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY))
    if (Date.now() - last < RELOAD_GAP_MS) return true
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
    return false
  } catch {
    // Sans stockage, rien n'arrêterait une boucle de rechargements
    return true
  }
}

const chunkErrors = new WeakSet<object>()

/** Un `import()` qui n'a pas abouti : l'app s'en remet seule, ce n'est pas un défaut à signaler. */
export function isChunkError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && chunkErrors.has(error)
}

/**
 * Un écran dont le morceau manque : la page s'ouvre à neuf sur l'écran demandé si le serveur
 * répond, sinon `onFailure`. Si l'apprenant est parti ailleurs pendant ce temps, rien ne s'ouvre.
 * Un échec qui revient juste après un rechargement n'est plus un morceau périmé, mais un défaut de
 * l'app (Vite annonce de la même façon un fichier qui plante en s'exécutant) : `onDefect`. Sans cela, le routeur abandonne sans rien dire : un bouton mort, ou une
 * page vide au lancement.
 */
export function recoverLostScreens(
  router: Router,
  onFailure: () => void,
  onDefect: (error: unknown) => void,
): void {
  // Vite signale ici, et ici seulement, un `import()` qui n'a pas abouti
  window.addEventListener('vite:preloadError', (event) => chunkErrors.add(event.payload))
  let navigations = 0
  router.beforeEach(() => void navigations++)
  router.onError(async (error, to) => {
    if (!isChunkError(error)) return
    const mine = navigations
    const reachable = await serverReachable()
    if (mine !== navigations) return
    if (reachable) {
      if (!reloadedLately()) return page.open(to.fullPath)
      chunkErrors.delete(error)
      onDefect(error)
    }
    if (router.currentRoute.value.matched.length === 0) screenLost.value = true
    else onFailure()
  })
}
