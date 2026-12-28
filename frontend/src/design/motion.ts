// Préférence « animations réduites » du système, pour les animations pilotées en JavaScript
// (compteurs, confettis) : le CSS, lui, est coupé par base.css.

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}
