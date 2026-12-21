<script setup lang="ts">
// Coquille des écrans du jeu : colonne mobile de 420 px au plus, indicateur hors ligne en haut,
// navigation basse. Un écran plein cadre (séance, activité) cache la navigation avec
// `meta: { fullscreen: true }` sur sa route.
import { computed } from 'vue'
import { RouterView, useRoute } from 'vue-router'

import OfflineIndicator from '@/components/shell/OfflineIndicator.vue'
import TabBar from '@/components/shell/TabBar.vue'

const route = useRoute()
const fullscreen = computed(() => route.meta.fullscreen === true)
</script>

<template>
  <div class="app" :class="{ 'app--tabs': !fullscreen }">
    <OfflineIndicator />
    <main class="screen">
      <RouterView />
    </main>
    <TabBar v-if="!fullscreen" />
  </div>
</template>

<style scoped>
.app {
  max-width: var(--column);
  margin: 0 auto;
  min-height: 100svh;
  min-height: 100dvh;
  background: var(--bg);
  display: flex;
  flex-direction: column;
  position: relative;
}

.app--tabs {
  padding-bottom: calc(var(--tabbar-h) + env(safe-area-inset-bottom));
}

.screen {
  flex: 1;
  display: flex;
  flex-direction: column;
}
</style>
