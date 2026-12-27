// Apparence claire, sombre, ou celle du téléphone. Réglage de l'appareil, pas du profil.
// `public/appearance.js` l'applique avant le premier affichage ; ici, on le lit et on le change.

export type Appearance = 'auto' | 'light' | 'dark'

export const APPEARANCE_KEY = 'bp.appearance'

/** Couleur de la barre du système : les mêmes valeurs que dans index.html. */
const THEME_COLORS = { light: '#ff6a3d', dark: '#17112b' } as const

export function getAppearance(): Appearance {
  try {
    const stored = localStorage.getItem(APPEARANCE_KEY)
    return stored === 'light' || stored === 'dark' ? stored : 'auto'
  } catch {
    // localStorage indisponible (navigation privée) : celle du téléphone
    return 'auto'
  }
}

export function applyAppearance(appearance: Appearance): void {
  const root = document.documentElement
  if (appearance === 'auto') delete root.dataset.theme
  else root.dataset.theme = appearance
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const own = meta.getAttribute('media')?.includes('dark') ? 'dark' : 'light'
    meta.content = THEME_COLORS[appearance === 'auto' ? own : appearance]
  }
}

export function setAppearance(appearance: Appearance): void {
  applyAppearance(appearance)
  try {
    if (appearance === 'auto') localStorage.removeItem(APPEARANCE_KEY)
    else localStorage.setItem(APPEARANCE_KEY, appearance)
  } catch {
    // Sans localStorage, le choix ne survit pas au rechargement
  }
}
