// Contenu des thèmes dont un écran a besoin : le charge, et dit où il en est.
import { computed, watch, type ComputedRef } from 'vue'

import { loadTheme, themeStatus } from '@/content/themes'
import { retryOrReload } from '@/services/pwa/chunks'

export type ContentStatus = 'loading' | 'failed' | 'ready'

export interface ThemeContent {
  /** `ready` : tout est là. Un thème retiré du catalogue n'est pas attendu. */
  status: ComputedRef<ContentStatus>
  /** Pour le bouton « Réessayer ». */
  retry: () => Promise<void>
}

export function useThemeContent(ids: () => readonly string[]): ThemeContent {
  // En une chaîne : une autre liste de mêmes thèmes ne relance rien
  const wanted = computed(() => [...new Set(ids())].sort().join(' '))
  const list = () => wanted.value.split(' ').filter(Boolean)
  const status = computed<ContentStatus>(() => {
    const all = list().map(themeStatus)
    if (all.includes('failed')) return 'failed'
    return all.includes('loading') ? 'loading' : 'ready'
  })
  const load = async () => {
    await Promise.all(list().map(loadTheme))
    return status.value === 'ready'
  }
  watch(wanted, load, { immediate: true })
  return { status, retry: () => retryOrReload(load) }
}
