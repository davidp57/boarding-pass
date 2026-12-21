// Thème de la route (`:themeId`), au niveau demandé par `?level=` s'il est écrit, sinon au niveau
// joué pour le profil (`core/levels.ts`, `playLevel`). Les pages d'un thème et de ses activités
// passent ce `?level=` d'un lien à l'autre : l'onglet choisi suit l'apprenant jusqu'à l'activité.
import { computed, type ComputedRef } from 'vue'
import { useRoute, type LocationQueryRaw } from 'vue-router'

import { getThemeFile } from '@/content/themes'
import { isLevel, levelsOf, playLevel, themeAt, type LevelId, type Theme } from '@/core/levels'
import type { ThemeFile } from '@/core/levels'
import { useProfileStore } from '@/stores/profile'

export interface RouteTheme {
  file: ComputedRef<ThemeFile | undefined>
  /** Niveau affiché : `?level=` s'il est écrit pour ce thème, sinon le niveau joué. */
  level: ComputedRef<LevelId | undefined>
  /** Niveau joué pour le profil, sans tenir compte de `?level=`. */
  defaultLevel: ComputedRef<LevelId | undefined>
  theme: ComputedRef<Theme | undefined>
  /** `?level=` à reporter dans un lien, vide au niveau joué (l'adresse reste courte). */
  levelQuery: ComputedRef<LocationQueryRaw>
}

export function useRouteTheme(): RouteTheme {
  const route = useRoute()
  const profileStore = useProfileStore()

  const file = computed(() => getThemeFile(String(route.params.themeId ?? '')))
  const defaultLevel = computed(() =>
    file.value ? playLevel(file.value, profileStore.profile ?? {}) : undefined,
  )
  const level = computed(() => {
    const wanted = route.query.level
    if (file.value && isLevel(wanted) && levelsOf(file.value).includes(wanted)) return wanted
    return defaultLevel.value
  })
  const theme = computed(() =>
    file.value && level.value ? themeAt(file.value, level.value) : undefined,
  )
  const levelQuery = computed<LocationQueryRaw>(() =>
    level.value && level.value !== defaultLevel.value ? { level: level.value } : {},
  )
  return { file, level, defaultLevel, theme, levelQuery }
}
