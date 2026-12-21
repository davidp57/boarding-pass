// Fin de parole détectée sur le téléphone, d'après le niveau sonore du micro (reconnaissance sur
// le serveur, voir docs/architecture.md). Logique pure : on lui donne un niveau à intervalles
// réguliers, elle dit quand la parole commence et quand elle est finie.

/** Silence, après la parole, qui marque la fin de la phrase. */
export const SILENCE_MS = 1000
/** Parole cumulée avant de croire qu'on parle (un claquement ne compte pas). */
export const MIN_SPEECH_MS = 150
/** Niveau efficace (RMS, de 0 à 1) en dessous duquel rien n'est jamais de la parole. */
export const MIN_SPEECH_LEVEL = 0.015
/** La parole dépasse le bruit de fond d'au moins ce facteur. */
export const NOISE_FACTOR = 3
/**
 * Début de capture qui sert seulement à mesurer le bruit de fond (le plus faible niveau relevé :
 * une parole qui commence tôt ne le fausse pas).
 */
export const CALIBRATION_MS = 200
/** Bruit de fond retenu au plus : une pièce bruyante ne doit pas rendre la voix inaudible. */
export const MAX_NOISE = 0.05

export type EndpointEvent = 'speechstart' | 'speechend'

export class SpeechEndpoint {
  private noise: number | null = null
  private speechMs = 0
  private speaking = false
  private lastLoud = 0
  private lastAt: number | null = null
  private ended = false
  private startedAt: number | null = null

  /** Seuil courant : le bruit de fond multiplié, jamais sous `MIN_SPEECH_LEVEL`. */
  get threshold(): number {
    return Math.max(MIN_SPEECH_LEVEL, (this.noise ?? 0) * NOISE_FACTOR)
  }

  /** Donne le niveau mesuré à l'instant `now` (ms) ; rend l'événement qu'il déclenche. */
  feed(level: number, now: number): EndpointEvent | null {
    if (this.ended) return null
    this.startedAt ??= now
    const elapsed = this.lastAt === null ? 0 : now - this.lastAt
    this.lastAt = now
    if (now - this.startedAt < CALIBRATION_MS) {
      this.noise = Math.min(this.noise ?? level, level, MAX_NOISE)
      return null
    }
    const loud = level >= this.threshold
    if (!loud) {
      // Le bruit de fond suit lentement les passages calmes
      const noise = this.noise === null ? level : this.noise * 0.9 + level * 0.1
      this.noise = Math.min(noise, MAX_NOISE)
    }
    if (!this.speaking) {
      this.speechMs = loud ? this.speechMs + elapsed : Math.max(0, this.speechMs - elapsed)
      if (loud && this.speechMs >= MIN_SPEECH_MS) {
        this.speaking = true
        this.lastLoud = now
        return 'speechstart'
      }
      return null
    }
    if (loud) this.lastLoud = now
    else if (now - this.lastLoud >= SILENCE_MS) {
      this.ended = true
      return 'speechend'
    }
    return null
  }
}

/** Niveau efficace d'un bloc d'échantillons (de -1 à 1). */
export function rms(samples: ArrayLike<number>): number {
  if (samples.length === 0) return 0
  let sum = 0
  for (let i = 0; i < samples.length; i++) sum += samples[i]! * samples[i]!
  return Math.sqrt(sum / samples.length)
}
