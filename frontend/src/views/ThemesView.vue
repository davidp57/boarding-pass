<script setup lang="ts">
// Thèmes : coquille navigable, remplie par l'écran Thèmes à venir.
import IconButton from '@/components/ui/IconButton.vue'
import ScreenHeader from '@/components/ui/ScreenHeader.vue'
</script>

<template>
  <ScreenHeader title="Thèmes">
    <template #actions>
      <IconButton icon="gear" label="Réglages" :to="{ name: 'settings' }" />
    </template>
  </ScreenHeader>
  <div class="body">
    <p class="soon">Le tableau des départs de tes thèmes arrive ici.</p>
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
