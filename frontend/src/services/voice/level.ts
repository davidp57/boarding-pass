// Niveau sonore du micro, pour la jauge du bouton pendant que l'apprenant parle (voir
// docs/architecture.md, « Maintenir pour parler »). Ne décide de rien : la fin de la parole,
// c'est l'apprenant qui la donne en relâchant le micro.

/** Intervalle entre deux mesures du niveau. */
export const LEVEL_INTERVAL_MS = 50

let context: AudioContext | null = null

/**
 * Contexte audio de la mesure, créé et relancé dans le geste : iOS laisse muet un contexte créé
 * hors geste. Rend null quand le navigateur n'en a pas.
 */
export function primeLevelMeter(): AudioContext | null {
  const Ctor =
    globalThis.AudioContext ??
    (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  try {
    context ??= new Ctor()
    void context.resume().catch(() => {})
    return context
  } catch {
    return null
  }
}

/** Pour les tests : oublie le contexte audio. */
export function resetLevelMeter(): void {
  context = null
}

/**
 * Mesure le niveau du flux `stream` et le donne à `onLevel`, de 0 à 1, toutes les
 * `LEVEL_INTERVAL_MS`. Rend la fonction qui arrête la mesure.
 *
 * Safari ne fait avancer un analyseur que s'il mène à une sortie : il passe donc par un gain à 0
 * relié aux haut-parleurs. Rien n'est joué, le gain coupe tout.
 */
export function startLevelMeter(stream: MediaStream, onLevel: (level: number) => void): () => void {
  const ctx = context ?? primeLevelMeter()
  if (!ctx) return () => {}
  let source: MediaStreamAudioSourceNode
  let mute: GainNode
  let analyser: AnalyserNode
  try {
    source = ctx.createMediaStreamSource(stream)
    analyser = ctx.createAnalyser()
    analyser.fftSize = 1024
    mute = ctx.createGain()
    mute.gain.value = 0
    source.connect(analyser)
    analyser.connect(mute)
    mute.connect(ctx.destination)
  } catch {
    return () => {}
  }
  const samples = new Float32Array(analyser.fftSize)
  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(samples)
    onLevel(displayLevel(rms(samples)))
  }, LEVEL_INTERVAL_MS)
  // Le contexte reste actif entre deux écoutes : un `suspend()` qui finirait après le `resume()`
  // de l'écoute suivante laisserait l'analyseur muet
  return () => {
    clearInterval(timer)
    source.disconnect()
    analyser.disconnect()
    mute.disconnect()
  }
}

/** Niveau efficace d'un bloc d'échantillons (de -1 à 1). */
export function rms(samples: ArrayLike<number>): number {
  if (samples.length === 0) return 0
  let sum = 0
  for (let i = 0; i < samples.length; i++) sum += samples[i]! * samples[i]!
  return Math.sqrt(sum / samples.length)
}

/**
 * Niveau à afficher, de 0 à 1. La racine carrée donne de la place aux voix faibles ; un niveau
 * efficace de 0,25 remplit la jauge. Réglage d'œil, pas de mesure : à revoir sur téléphone.
 */
export function displayLevel(level: number): number {
  return Math.min(1, Math.sqrt(Math.max(0, level) / 0.25))
}
