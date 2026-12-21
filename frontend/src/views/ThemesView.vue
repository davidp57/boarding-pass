<script setup lang="ts">
// Thèmes : jouer. Le tableau des départs de tout le catalogue ; chaque ligne montre les niveaux
// écrits du thème (A1, A2, B1) et ouvre la page du thème, sur le niveau du profil.
// Mettre un thème à bord (pour les séances) se fait dans les réglages, pas ici.
import { computed } from 'vue'

import { themeDepartures } from '@/components/themes/departures'
import { DepartureBoard, IconButton, ScreenHeader, type DepartureRow } from '@/components/ui'
import { themes } from '@/content/themes'

const rows = computed(() => themeDepartures(themes, []))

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
      les <RouterLink :to="{ name: 'settings', hash: '#s-themes' }">réglages</RouterLink>. A1, A2 et
      B1 sont les niveaux débutant, intermédiaire et avancé ; en pointillés, ceux qui arrivent
      bientôt.
    </p>
    <DepartureBoard :rows="rows" :link="link" />
  </div>
</template>

<style scoped>
.body {
  padding: 4px var(--gutter) 24px;
  display: flex;
  flex-direction: column;
  gap: var(--gap);
}

.legend {
  margin: 0;
  font-size: 14px;
  color: var(--muted);
}
</style>
