// Invite d'installation de la PWA (Chrome Android, Edge, Chrome de bureau).
// Le navigateur émet `beforeinstallprompt` tôt, une seule fois : on le garde pour le rejouer
// quand l'apprenant touche « Installer ». Safari iOS n'a pas cet événement : on y explique
// le geste à faire (« Partager », puis « Sur l'écran d'accueil »).

import { ref } from 'vue'

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/** Le navigateur propose l'installation et l'app n'est pas encore installée. */
export const canInstall = ref(false)
/** L'app tourne installée (écran d'accueil, fenêtre à part). */
export const installed = ref(false)

let deferred: BeforeInstallPromptEvent | null = null

export function listenForInstallPrompt(): void {
  if (typeof window === 'undefined') return
  installed.value = window.matchMedia?.('(display-mode: standalone)').matches ?? false
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferred = event as BeforeInstallPromptEvent
    canInstall.value = true
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    canInstall.value = false
    installed.value = true
  })
}

/** Ouvre la fenêtre d'installation du navigateur ; vrai si l'apprenant a accepté. */
export async function promptInstall(): Promise<boolean> {
  const event = deferred
  if (!event) return false
  deferred = null
  canInstall.value = false
  await event.prompt()
  const { outcome } = await event.userChoice
  return outcome === 'accepted'
}

/** iPhone ou iPad, où l'installation passe par le menu « Partager » de Safari. */
export function isIos(): boolean {
  if (typeof navigator === 'undefined') return false
  return /iphone|ipad|ipod/i.test(navigator.userAgent)
}
