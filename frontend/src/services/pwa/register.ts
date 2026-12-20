/// <reference types="vite-plugin-pwa/client" />
// Enregistrement du service worker (voir vite.config.ts, `VitePWA`).
//
// Une nouvelle version ne doit jamais couper l'apprenant au milieu d'une scène. Recharger dès que
// l'app passe en arrière-plan ne suffit pas : un coup d'œil à une notification, et la scène est
// perdue au retour. La nouvelle version s'installe donc au retour d'une longue absence
// (`IDLE_BEFORE_UPDATE`), ou au prochain lancement à froid ; l'interface peut aussi l'installer
// à un moment calme (fin de séance) avec `applyUpdate`, ou proposer un bouton via `updateAvailable`.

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
/** Absence au-delà de laquelle on considère qu'aucune activité n'est en cours. */
export const IDLE_BEFORE_UPDATE = 30 * 60 * 1000

let hiddenAt: number | null = null

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return
  updateServiceWorker = registerSW({
    immediate: true,
    onNeedRefresh() {
      updateAvailable.value = true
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
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now()
      return
    }
    const away = hiddenAt === null ? 0 : Date.now() - hiddenAt
    hiddenAt = null
    if (updateAvailable.value && away >= IDLE_BEFORE_UPDATE) void applyUpdate()
  })
}
