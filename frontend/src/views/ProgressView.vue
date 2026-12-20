<script setup lang="ts">
// Progrès : coquille navigable, remplie par l'écran Progrès à venir.
import IconButton from '@/components/ui/IconButton.vue'
import ScreenHeader from '@/components/ui/ScreenHeader.vue'
</script>

<template>
  <ScreenHeader title="Progrès">
    <template #actions>
      <IconButton icon="gear" label="Réglages" :to="{ name: 'settings' }" />
    </template>
  </ScreenHeader>
  <div class="body">
    <p class="soon">Ton passeport, tes tampons et ta série arrivent ici.</p>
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
