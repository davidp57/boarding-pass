// Ce que dit l'app quand un audio n'est pas sur l'appareil et qu'il n'y a pas de réseau (voir
// docs/architecture.md, « Hors ligne »). Le message renvoie là où l'audio se télécharge : la page du
// thème, sauf dans un écran qui en annonce un autre.
import { inject, provide, type InjectionKey } from 'vue'

import { dismissToast, toast } from '@/components/ui/toasts'
import { isAudioMissing } from '@/services/voice/tts'

/** Où l'audio de l'écran se télécharge ; `nowhere` pour les phrases de l'app elle-même. */
export type AudioHome = 'theme' | 'dictionary' | 'nowhere'

const HOME: InjectionKey<AudioHome> = Symbol('audio-home')

const MISSING = "Cet audio n'est pas sur ton téléphone."
const ADVICE: Record<AudioHome, string> = {
  theme: 'Télécharge-le depuis la page du thème quand tu auras du réseau.',
  dictionary: 'Télécharge-le depuis le dictionnaire quand tu auras du réseau.',
  nowhere: 'Réessaie quand tu auras du réseau.',
}
/** Le temps de lire deux phrases ; le message couvre le micro, et un appui le ferme. */
const DURATION_MS = 5000

/** L'écran dit d'où vient son audio, pour tout ce qu'il contient. */
export function provideAudioHome(home: AudioHome): void {
  provide(HOME, home)
}

// Des appuis répétés remplacent le message, au lieu de l'empiler
let shown: number | null = null

export function useAudioNotice() {
  const home = inject(HOME, 'theme')
  let told = false

  /** Affiche le message si `error` est un audio absent ; dit si c'était le cas. */
  function tell(error: unknown): boolean {
    if (!isAudioMissing(error)) return false
    if (shown !== null) dismissToast(shown)
    shown = toast(`${MISSING} ${ADVICE[home]}`, { duration: DURATION_MS })
    return true
  }

  /** Pareil pour une lecture que l'app lance seule : le message ne vient qu'une fois par activité. */
  function tellOnce(error: unknown): boolean {
    if (!isAudioMissing(error)) return false
    if (!told) tell(error)
    told = true
    return true
  }

  return { tell, tellOnce }
}
