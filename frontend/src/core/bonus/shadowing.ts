// Shadowing (BIZ-012) : l'app lit la phrase en vitesse lente, puis normale, l'apprenante répète
// en même temps ; enfin elle la dit seule au micro. Les deux premiers passages s'enchaînent seuls.

export const SHADOWING_PASSES = ['slow', 'normal', 'solo'] as const

export type ShadowingPass = (typeof SHADOWING_PASSES)[number]

/** Passage suivant ; `null` après le passage au micro. */
export function nextShadowingPass(pass: ShadowingPass): ShadowingPass | null {
  return SHADOWING_PASSES[SHADOWING_PASSES.indexOf(pass) + 1] ?? null
}

/** Le passage se lance sans toucher l'écran : seul le passage au micro attend un geste. */
export function isAutomaticPass(pass: ShadowingPass): boolean {
  return pass !== 'solo'
}
