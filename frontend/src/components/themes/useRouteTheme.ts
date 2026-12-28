// Thème de la route (`:themeId`), au niveau demandé par `?level=` s'il est écrit, sinon au niveau
// joué pour le profil (`core/levels.ts`, `playLevel`). Les pages d'un thème et de ses activités
// passent ce `?level=` d'un lien à l'autre : l'onglet choisi suit l'apprenant jusqu'à l'activité.
import { computed, shallowRef, watch, type ComputedRef } from 'vue'
import { useRoute, type LocationQueryRaw } from 'vue-router'

import { getSummary, getThemeFile } from '@/content/themes'
import type { CallsignChoice } from '@/core/callsign'
import { isLevel, levelsOf, playLevel, themeAt, type LevelId, type Theme } from '@/core/levels'
import type { ThemeFile } from '@/core/levels'
import { useProfileStore } from '@/stores/profile'

import { useThemeContent, type ThemeContent } from './useThemeContent'

export interface RouteTheme {
  /** Contenu du thème : tant qu'il n'est pas `ready`, `file` et `theme` sont vides. */
  content: ThemeContent
  /** Titre du thème, connu avant son contenu ; vide s'il n'est pas au catalogue. */
  title: ComputedRef<string>
  file: ComputedRef<ThemeFile | undefined>
  /** Niveau affiché : `?level=` s'il est écrit pour ce thème, sinon le niveau joué. */
  level: ComputedRef<LevelId | undefined>
  /** Niveau joué pour le profil, sans tenir compte de `?level=`. */
  defaultLevel: ComputedRef<LevelId | undefined>
  theme: ComputedRef<Theme | undefined>
  /** `?level=` à reporter dans un lien, vide au niveau joué (l'adresse reste courte). */
  levelQuery: ComputedRef<LocationQueryRaw>
}

/**
 * `freeze` : garde l'indicatif du départ. Le profil peut changer en cours d'activité, depuis un
 * autre appareil ; l'exercice, lui, ne change pas de phrases en route.
 */
export function useRouteTheme({ freeze = false } = {}): RouteTheme {
  const route = useRoute()
  const profileStore = useProfileStore()
  // Le premier profil connu : une adresse ouverte directement peut le précéder
  const kept = shallowRef<CallsignChoice | null>(null)
  watch(
    () => profileStore.profile,
    (profile) => {
      if (profile) kept.value ??= { callsign: profile.callsign }
    },
    { immediate: true },
  )

  const themeId = computed(() => String(route.params.themeId ?? ''))
  const content = useThemeContent(() => [themeId.value])
  const title = computed(() => getSummary(themeId.value)?.title ?? '')
  const file = computed(() =>
    getThemeFile(themeId.value, {
      callsign: (freeze ? kept.value : profileStore.profile)?.callsign,
    }),
  )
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
  return { content, title, file, level, defaultLevel, theme, levelQuery }
}
