// Sons courts du jeu, synthétisés avec Web Audio : aucun fichier à télécharger ni à précacher.
// Ils suivent le réglage « Sons » du profil (`soundsEnabled`) : `useSounds().play('ok')`.
// Le premier son doit partir d'un geste de l'apprenant (contrainte des navigateurs mobiles).

import { useProfileStore } from '@/stores/profile'

export type SoundName = 'tap' | 'ok' | 'retry' | 'xp' | 'stamp'

interface Note {
  /** Fréquence en hertz. */
  f: number
  /** Départ, en secondes après l'appel. */
  at: number
  /** Durée en secondes. */
  d: number
  type?: OscillatorType
  gain?: number
}

const SOUNDS: Record<SoundName, Note[]> = {
  tap: [{ f: 660, at: 0, d: 0.05, type: 'triangle', gain: 0.12 }],
  ok: [
    { f: 784, at: 0, d: 0.1, type: 'triangle' },
    { f: 1175, at: 0.09, d: 0.18, type: 'triangle' },
  ],
  retry: [
    { f: 392, at: 0, d: 0.12, type: 'sine' },
    { f: 330, at: 0.11, d: 0.2, type: 'sine' },
  ],
  xp: [
    { f: 659, at: 0, d: 0.08, type: 'square', gain: 0.06 },
    { f: 784, at: 0.07, d: 0.08, type: 'square', gain: 0.06 },
    { f: 1047, at: 0.14, d: 0.08, type: 'square', gain: 0.06 },
    { f: 1319, at: 0.21, d: 0.2, type: 'square', gain: 0.06 },
  ],
  stamp: [
    { f: 110, at: 0, d: 0.16, type: 'sine', gain: 0.5 },
    { f: 70, at: 0.01, d: 0.22, type: 'triangle', gain: 0.3 },
  ],
}

let context: AudioContext | null = null

function audio(): AudioContext | null {
  if (context) return context
  const Ctor =
    globalThis.AudioContext ??
    (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  context = new Ctor()
  return context
}

/** Joue un son, sans tenir compte du réglage. Silencieux si le navigateur ne sait pas. */
export function playSound(name: SoundName): void {
  const ctx = audio()
  if (!ctx) return
  if (ctx.state === 'suspended') void ctx.resume()
  const start = ctx.currentTime + 0.01
  for (const note of SOUNDS[name]) {
    const osc = ctx.createOscillator()
    const env = ctx.createGain()
    osc.type = note.type ?? 'sine'
    osc.frequency.value = note.f
    const t0 = start + note.at
    const peak = note.gain ?? 0.18
    env.gain.setValueAtTime(0.0001, t0)
    env.gain.exponentialRampToValueAtTime(peak, t0 + 0.01)
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + note.d)
    osc.connect(env).connect(ctx.destination)
    osc.start(t0)
    osc.stop(t0 + note.d + 0.02)
  }
}

/** Sons du jeu, coupés quand le profil les désactive. */
export function useSounds() {
  const profile = useProfileStore()
  return {
    play(name: SoundName): void {
      if (profile.profile?.soundsEnabled === false) return
      playSound(name)
    },
  }
}
