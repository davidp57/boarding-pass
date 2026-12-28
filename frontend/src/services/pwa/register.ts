/// <reference types="vite-plugin-pwa/client" />
// Enregistrement du service worker (voir vite.config.ts, `VitePWA`).
//
// Une nouvelle version ne doit jamais couper l'apprenant au milieu d'une scène. Recharger dès que
// l'app passe en arrière-plan ne suffit pas : un coup d'œil à une notification, et la scène est
// perdue au retour. La nouvelle version s'installe donc au retour d'une longue absence
// (`IDLE_BEFORE_UPDATE`), ou au prochain lancement à froid ; l'interface peut aussi l'installer
// à un moment calme avec `applyUpdate` : fin de séance, feuille de l'accueil (`UpdateSheet`), bouton
// de « Mon compte et l'app ».
//
// Rien ne se perd au rechargement : chaque action et chaque réglage sont écrits dans IndexedDB
// avant leur envoi, et la séance en pause est dans localStorage.

import { ref } from 'vue'
import { registerSW } from 'virtual:pwa-register'

import { page } from './chunks'

/** Une nouvelle version est prête et attend un moment calme. */
export const updateAvailable = ref(false)
/** « Plus tard » : l'accueil ne la propose plus jusqu'à la prochaine ouverture de l'app. */
export const updatePostponed = ref(false)
/** Installation demandée : la page va se recharger. */
export const updating = ref(false)
/** Le dernier rechargement demandé n'est pas venu. */
export const updateStalled = ref(false)
/** L'app est en cache : elle s'ouvrira sans réseau. */
export const offlineReady = ref(false)

let updateServiceWorker: ((reload?: boolean) => Promise<void>) | null = null
let registration: ServiceWorkerRegistration | null = null

/** Au-delà, l'écran est rendu à l'apprenant : le rechargement ne viendra sans doute pas. */
export const RELOAD_TIMEOUT = 8_000

let installing: Promise<false> | null = null

/**
 * Installe la nouvelle version tout de suite, ce qui recharge la page. La promesse n'aboutit donc
 * que si le rechargement n'est pas venu : elle rend `false`, et l'appelant rend la main.
 */
export function applyUpdate(): Promise<false> {
  installing ??= install().finally(() => (installing = null))
  return installing
}

async function install(): Promise<false> {
  updating.value = true
  updateStalled.value = false
  const worker = registration?.waiting
  if (worker) {
    // `registerSW` recharge aussi, quand la nouvelle version prend la page en main ; l'activation
    // couvre le cas où cet événement n'arrive pas
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated') page.reload()
    })
    void updateServiceWorker?.(true)
  } else {
    // Déjà active, il ne manque que le rechargement : un autre onglet l'a installée, ou la page date
    // du tout premier lancement, que le service worker ne tient pas encore
    page.reload()
  }
  await new Promise((resolve) => setTimeout(resolve, RELOAD_TIMEOUT))
  // Active sans que la page l'ait appris
  if (worker && registration?.waiting !== worker) page.reload()
  updating.value = false
  updateStalled.value = true
  return false
}

/** Période de vérification d'une nouvelle version pour une app restée ouverte. */
const CHECK_INTERVAL = 60 * 60 * 1000
/** Délai minimum entre deux recherches : passer d'une app à l'autre n'en lance pas à chaque fois. */
export const CHECK_GAP = 5 * 60 * 1000
/** Absence au-delà de laquelle on considère qu'aucune activité n'est en cours. */
export const IDLE_BEFORE_UPDATE = 30 * 60 * 1000

let checkedAt = 0
let hiddenAt: number | null = null

/** Cherche une nouvelle version. Silencieux hors ligne : le prochain retour réessaiera. */
async function checkForUpdate(): Promise<void> {
  if (!registration || Date.now() - checkedAt < CHECK_GAP) return
  checkedAt = Date.now()
  try {
    await registration.update()
  } catch {
    checkedAt = 0
  }
}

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
    onRegisteredSW(_url, registered) {
      if (!registered) return
      registration = registered
      // L'enregistrement vient de chercher une nouvelle version
      checkedAt = Date.now()
      setInterval(() => void checkForUpdate(), CHECK_INTERVAL)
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
    else void checkForUpdate()
  })
}
