<script setup lang="ts">
// Défi à deux : coquille navigable, remplie par l'écran Défi à deux à venir.
import IconButton from '@/components/ui/IconButton.vue'
import ScreenHeader from '@/components/ui/ScreenHeader.vue'
</script>

<template>
  <ScreenHeader title="Défi à deux">
    <template #actions>
      <IconButton icon="gear" label="Réglages" :to="{ name: 'settings' }" />
    </template>
  </ScreenHeader>
  <div class="body">
    <p class="soon">Le défi à deux, pour jouer avec quelqu'un, arrive ici.</p>
  </div>
</template>

<style scoped>
.body {
  padding: 4px var(--gutter) var(--gutter);
}

.soon {
  color: var(--muted);
}
</style>
