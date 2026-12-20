<script setup lang="ts">
// Thèmes : jouer. Le tableau des départs de tout le catalogue, filtré par niveau d'anglais (celui
// du profil au départ) ; chaque ligne ouvre la page du thème et ses exercices.
// Mettre un thème à bord (pour les séances) se fait dans les réglages, pas ici.
import { computed, ref, watch } from 'vue'

import { themeDepartures } from '@/components/themes/departures'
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
const rows = computed(() => themeDepartures(shown.value, []))

function link(row: DepartureRow) {
  return { name: 'theme', params: { themeId: row.id } }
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
      Touche une destination pour jouer ses exercices. Les thèmes de tes séances se choisissent dans
      les <RouterLink :to="{ name: 'settings', hash: '#s-themes' }">réglages</RouterLink>.
    </p>
    <SegmentedControl
      :model-value="level"
      @update:model-value="pick"
      label="Niveau des thèmes"
      :options="LEVELS"
    />
    <DepartureBoard v-if="rows.length" :rows="rows" :link="link" />
    <p v-else class="empty">
      Aucun thème à ce niveau pour l’instant. Les thèmes débutants t’attendent.
    </p>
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
</style>
