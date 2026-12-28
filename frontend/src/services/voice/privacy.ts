// Où part la voix, selon la reconnaissance réellement utilisée sur cet appareil (BIZ-051).
// Sources : README, « Où part la voix ».

import {
  currentEnvironment,
  getAsrMode,
  isWebKitEngine,
  resolveStrategy,
  type AsrMode,
} from './strategy'

/** Qui reçoit la voix quand le navigateur écoute lui-même. */
export type BrowserVendor = 'google' | 'microsoft' | 'apple' | 'other'

/** Navigateurs bâtis sur Chromium, mais qui ne sont ni Chrome ni Edge. */
const OTHER_CHROMIUM = /OPR\/|SamsungBrowser\/|YaBrowser\/|Vivaldi\/|; wv\)/

interface Brands {
  brands?: { brand: string }[]
}

/**
 * `brands` vient de `navigator.userAgentData`, plus sûr que le user-agent : Brave, par exemple,
 * s'annonce comme Chrome dans le second seulement.
 */
export function browserVendor(userAgent: string, brands?: readonly string[]): BrowserVendor {
  if (isWebKitEngine(userAgent)) return 'apple'
  if (OTHER_CHROMIUM.test(userAgent)) return 'other'
  if (brands?.length) {
    if (brands.includes('Microsoft Edge')) return 'microsoft'
    return brands.includes('Google Chrome') ? 'google' : 'other'
  }
  if (/Edg(A|iOS)?\//.test(userAgent)) return 'microsoft'
  return /Chrome\//.test(userAgent) ? 'google' : 'other'
}

const BROWSER_TEXT: Record<BrowserVendor, string> = {
  google: "Ta voix est envoyée à Google le temps de l'écoute.",
  microsoft: "Ta voix est envoyée à Microsoft le temps de l'écoute.",
  apple:
    "Ton appareil écoute avec la reconnaissance d'Apple. Ta voix peut être envoyée à Apple le temps de l'écoute.",
  other: "Ta voix peut être envoyée à l'éditeur de ton navigateur le temps de l'écoute.",
}

/** Une ou deux phrases à montrer à l'apprenant, pour le mode actif sur cet appareil. */
export function voiceDestination(mode: AsrMode = getAsrMode()): string {
  const env = currentEnvironment()
  switch (resolveStrategy(mode, env)) {
    case 'server':
      return "Ta voix va sur le serveur de l'app, qui la transcrit puis l'oublie. Rien n'est gardé."
    case 'browser': {
      const data = (navigator as Navigator & { userAgentData?: Brands }).userAgentData
      const brands = data?.brands?.map((b) => b.brand)
      return BROWSER_TEXT[browserVendor(env.userAgent, brands)]
    }
    default:
      return "Ce navigateur ne sait pas écouter : tu diras « Je l'ai dit ». Ta voix ne quitte pas ton appareil."
  }
}
