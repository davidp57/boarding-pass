// Version de l'app et commit de l'image, fixés au build (voir vite.config.ts) : les Réglages et
// le journal de /diag-micro les affichent, pour savoir ce qui tourne sur un téléphone.

/** Numéro de version, celui de pyproject.toml. */
export const APP_VERSION = __APP_VERSION__
/** Commit de l'image sur 7 caractères ; `dev` hors image. */
export const GIT_SHA = __GIT_SHA__

/** « 0.1.0 (a1b2c3d) » */
export const VERSION_LABEL = `${APP_VERSION} (${GIT_SHA})`
