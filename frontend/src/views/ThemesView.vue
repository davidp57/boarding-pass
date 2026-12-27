<script setup lang="ts">
// Thèmes : jouer. Le tableau des départs de tout le catalogue ; chaque ligne montre les niveaux
// écrits du thème (A1, A2, B1) et ouvre la page du thème, sur le niveau du profil. Les thèmes à
// bord viennent en premier, avec leur pastille ; on met à bord depuis la page du thème.
import { computed } from 'vue'

import { aboardFirst, themeDepartures } from '@/components/themes/departures'
import { DepartureBoard, IconButton, ScreenHeader, type DepartureRow } from '@/components/ui'
import { themes } from '@/content/themes'
import { useProfileStore } from '@/stores/profile'

const profileStore = useProfileStore()
const rows = computed(() => {
  const active = profileStore.profile?.activeThemes ?? []
  return themeDepartures(aboardFirst(themes, active), active)
})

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
      Touche une destination pour jouer ses exercices ou la mettre à bord : tes séances piochent
      dans les thèmes à bord. A1, A2 et B1 sont les niveaux débutant, intermédiaire et avancé ; en
      pointillés, ceux qui arrivent bientôt.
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
  font-size: var(--text-14);
  color: var(--muted);
}
</style>
