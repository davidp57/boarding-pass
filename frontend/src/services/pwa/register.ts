/// <reference types="vite-plugin-pwa/client" />
// Enregistrement du service worker (voir vite.config.ts, `VitePWA`).
//
// Une nouvelle version ne doit jamais couper l'apprenant au milieu d'une scène : elle attend,
// puis s'installe dès que l'app passe en arrière-plan (onglet caché, app quittée). Au retour,
// l'apprenant est sur la nouvelle version. `updateAvailable` permet aussi de proposer un bouton.

import { ref } from 'vue'
import { registerSW } from 'virtual:pwa-register'

/** Une nouvelle version est prête et attend un moment calme. */
export const updateAvailable = ref(false)
/** L'app est en cache : elle s'ouvrira sans réseau. */
export const offlineReady = ref(false)

let updateServiceWorker: ((reload?: boolean) => Promise<void>) | null = null

/** Installe la nouvelle version tout de suite (recharge la page). */
export async function applyUpdate(): Promise<void> {
  await updateServiceWorker?.(true)
}

/** Période de vérification d'une nouvelle version pour une app restée ouverte. */
const CHECK_INTERVAL = 60 * 60 * 1000

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return
  updateServiceWorker = registerSW({
    immediate: true,
    onNeedRefresh() {
      updateAvailable.value = true
      if (document.visibilityState === 'hidden') void applyUpdate()
    },
    onOfflineReady() {
      offlineReady.value = true
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return
      setInterval(() => void registration.update(), CHECK_INTERVAL)
    },
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && updateAvailable.value) void applyUpdate()
  })
}
