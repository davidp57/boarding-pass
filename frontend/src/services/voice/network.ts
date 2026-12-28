// Réseau, vu des exercices (voir docs/architecture.md, « Micro hors ligne ») : dit à l'état des
// services voix quand le serveur n'est plus joignable, et quand il l'est de nouveau.
// Le navigateur se trompe dans un sens : il peut se dire en ligne sur un réseau qui ne mène nulle
// part. Le retour se vérifie donc auprès du serveur, sans attendre un essai réussi au micro.

import { serverReachable } from '@/services/reachable'

import { getVoiceState, setOffline } from './state'

/** Entre deux vérifications du retour, tant que le navigateur se dit en ligne. */
export const RECHECK_MS = 5000

let watchers = 0
let timer: ReturnType<typeof setInterval> | undefined
let checking = false

/** Le navigateur se sait hors ligne ; sans l'information, il est supposé en ligne. */
export function browserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

/** Relève l'état du réseau ; hors ligne, demande au serveur s'il est de retour. */
export async function checkNetwork(): Promise<void> {
  if (browserOffline()) return setOffline(true)
  if (!getVoiceState().offline || checking) return
  checking = true
  try {
    const back = await serverReachable()
    // Le réseau a pu repartir pendant la question
    if (back && !browserOffline()) setOffline(false)
  } finally {
    checking = false
  }
}

const onChange = () => void checkNetwork()

/** Suit le réseau tant qu'un composant en a besoin ; rend de quoi arrêter. */
export function watchNetwork(): () => void {
  watchers += 1
  if (watchers === 1) {
    window.addEventListener('online', onChange)
    window.addEventListener('offline', onChange)
    timer = setInterval(onChange, RECHECK_MS)
  }
  onChange()
  let stopped = false
  return () => {
    if (stopped) return
    stopped = true
    watchers -= 1
    if (watchers > 0) return
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
    clearInterval(timer)
  }
}
