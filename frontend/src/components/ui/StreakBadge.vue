<script setup lang="ts">
// Pastille de série : flamme soleil sur fond sombre, posée sur l'en-tête mandarine de l'accueil.
import { computed } from 'vue'

import BpIcon from './BpIcon.vue'

const props = defineProps<{ days: number }>()
const text = computed(() => `${props.days} jour${props.days > 1 ? 's' : ''}`)
</script>

<template>
  <div class="streak" :aria-label="`Série de ${text}`" role="img">
    <BpIcon name="flame" :size="22" />
    <span aria-hidden="true">{{ text }}</span>
  </div>
</template>

<style scoped>
.streak {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px 6px 8px;
  border-radius: var(--r-pill);
  background: var(--on-bright);
  color: var(--sun);
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-22);
  line-height: 1.2;
}
</style>
