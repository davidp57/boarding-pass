/// <reference types="vite/client" />

declare const __APP_VERSION__: string
/** Commit de l'image, sur 7 caractères ; `dev` hors image. */
declare const __GIT_SHA__: string

// Contenu découpé à la construction (`vite/content.ts`)
declare module 'virtual:themes' {
  export const summaries: import('@/content/summary').ThemeSummary[]
  /** Un chargeur par thème, clé : son identifiant. */
  export const loaders: Record<string, () => Promise<typeof import('virtual:theme/*')>>
}
declare module 'virtual:theme/*' {
  export const file: import('@/core/levels').ThemeFile
  /** `null` sans index audio à la construction. */
  export const audio: import('@/services/voice/audio').AudioIndex | null
}
declare module 'virtual:audio-app' {
  const index: import('@/services/voice/audio').AudioIndex | null
  export default index
}
declare module 'virtual:audio-vocabulary' {
  const index: import('@/services/voice/audio').AudioIndex | null
  export default index
}
