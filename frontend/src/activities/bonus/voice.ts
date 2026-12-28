// Lecture des répliques des activités bonus : voix du profil, et sans synthèse vocale, le temps
// de lire à l'écran (même règle que la scène jouée).

import { announce } from '@/components/ui/announcer'
import { useAudioNotice } from '@/components/voice'
import { speak } from '@/services/voice/tts'
import { useProfileStore } from '@/stores/profile'

export function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Temps laissé pour lire une réplique quand l'app ne peut pas la dire. */
export function readingTimeMs(text: string): number {
  return 1200 + text.length * 40
}

export function useLineVoice() {
  const profile = useProfileStore()
  const notice = useAudioNotice()

  /** Lit la réplique ; sans synthèse, le lecteur d'écran la dit, et on attend. */
  async function voice(text: string): Promise<void> {
    try {
      await speak(text, {
        accent: profile.profile?.voice ?? 'en-US',
        speed: profile.profile?.slowSpeech ? 'slow' : 'normal',
      })
    } catch (error) {
      notice.tellOnce(error)
      announce({ en: text })
      await wait(readingTimeMs(text))
    }
  }

  return { voice }
}
