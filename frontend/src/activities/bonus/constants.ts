// Réglages des activités bonus vocales, partagés avec leurs tests.

/** Pause entre deux passages du shadowing, le temps de reprendre son souffle. */
export const PASS_PAUSE_MS = 700

/** Phrases d'une séance de shadowing. */
export const SHADOWING_COUNT = 3

/** Intervalle de rafraîchissement du chrono de la phrase la plus rapide. */
export const CHRONO_TICK_MS = 100

/** « 2,4 s » : un temps en millisecondes, lisible. */
export function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1).replace('.', ',')} s`
}
