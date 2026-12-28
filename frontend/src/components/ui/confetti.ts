// Confettis de récompense (canvas-confetti, 4 Ko gzip), aux couleurs de la maquette.
// Rien sous « animations réduites » : la récompense reste lisible sans eux.

import confetti from 'canvas-confetti'

import { prefersReducedMotion } from '@/design/motion'

const COLORS = ['#FF6A3D', '#FFC93C', '#0B7375', '#3CC7C4', '#6A35CF', '#B79BFF']

/** Gerbe de confettis depuis le bas de l'écran (fin de séance, niveau gagné). */
export function celebrate(intensity: 'small' | 'big' = 'small'): void {
  if (prefersReducedMotion()) return
  const big = intensity === 'big'
  const base = {
    colors: COLORS,
    disableForReducedMotion: true,
    ticks: big ? 260 : 180,
    zIndex: 60,
  }
  void confetti({ ...base, particleCount: big ? 120 : 60, spread: 70, origin: { x: 0.5, y: 0.9 } })
  if (big) {
    void confetti({ ...base, particleCount: 50, angle: 60, spread: 55, origin: { x: 0, y: 0.8 } })
    void confetti({ ...base, particleCount: 50, angle: 120, spread: 55, origin: { x: 1, y: 0.8 } })
  }
}
