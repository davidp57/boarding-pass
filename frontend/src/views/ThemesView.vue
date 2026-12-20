<script setup lang="ts">
// Thèmes : le tableau des départs du catalogue, filtré par niveau d'anglais (celui du profil au
// départ). Le statut d'une ligne met le thème à bord ou l'en retire ; la ligne ouvre sa page.
import { computed, ref, watch } from 'vue'

import { themeDepartures } from '@/components/themes/departures'
import { plural } from '@/components/progress/labels'
import {
  DepartureBoard,
  IconButton,
  ScreenHeader,
  SegmentedControl,
  type DepartureRow,
} from '@/components/ui'
import { themes } from '@/content/themes'
import type { Level } from '@/services/api'
import { useProfileStore } from '@/stores/profile'

const profileStore = useProfileStore()
const active = computed(() => profileStore.profile?.activeThemes ?? [])

const LEVELS: { value: Level; label: string }[] = [
  { value: 'beginner', label: 'Débutant' },
  { value: 'intermediate', label: 'Intermédiaire' },
  { value: 'advanced', label: 'Avancé' },
]
const level = ref<Level>(profileStore.profile?.level ?? 'beginner')
// Le profil peut arriver après le montage (rechargement) : il donne le niveau de départ, tant
// que l'apprenant n'a pas choisi lui-même
let picked = false
watch(
  () => profileStore.profile?.level,
  (profileLevel) => {
    if (profileLevel && !picked) level.value = profileLevel
  },
)
function pick(value: Level): void {
  picked = true
  level.value = value
}

const shown = computed(() => themes.filter((theme) => theme.level === level.value))
const rows = computed(() => themeDepartures(shown.value, active.value))
const chosen = computed(() => active.value.filter((id) => themes.some((t) => t.id === id)).length)

function link(row: DepartureRow) {
  return { name: 'theme', params: { themeId: row.id } }
}

function toggle(id: string): void {
  if (!profileStore.profile) return
  const next = active.value.includes(id)
    ? active.value.filter((themeId) => themeId !== id)
    : [...active.value, id]
  void profileStore.save({ activeThemes: next })
}
</script>

<template>
  <ScreenHeader title="Thèmes">
    <template #actions>
      <IconButton icon="gear" label="Réglages" :to="{ name: 'settings' }" />
    </template>
  </ScreenHeader>
  <div class="body">
    <p class="legend">
      Choisis les thèmes de tes séances : touche « Disponible » pour mettre un thème à bord. Touche
      une destination pour voir ses activités.
    </p>
    <SegmentedControl
      :model-value="level"
      @update:model-value="pick"
      label="Niveau des thèmes"
      :options="LEVELS"
    />
    <DepartureBoard v-if="rows.length" :rows="rows" :link="link" @toggle="toggle" />
    <p v-else class="empty">
      Aucun thème à ce niveau pour l’instant. Les thèmes débutants t’attendent.
    </p>
    <div class="chosen">
      <strong>{{
        chosen ? `${plural(chosen, 'destination')} à bord` : 'Aucune destination à bord'
      }}</strong>
      <p>Tes séances piochent les mots nouveaux dans ces thèmes.</p>
    </div>
  </div>
</template>

<style scoped>
.body {
  padding: 4px var(--gutter) 24px;
  display: flex;
  flex-direction: column;
  gap: var(--gap);
}

.legend,
.empty {
  margin: 0;
  font-size: 14px;
  color: var(--muted);
}

.chosen {
  border-radius: var(--r-m);
  background: var(--sunk);
  padding: 14px 16px;
}

.chosen strong {
  font-family: var(--f-display);
  font-size: 22px;
}

.chosen p {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
}
</style>
