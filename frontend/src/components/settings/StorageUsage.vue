<script setup lang="ts">
// Place occupée par l'app sur l'appareil, et si le navigateur s'est engagé à la garder. Rien à
// l'écran quand le navigateur ne le dit pas.
import { onMounted, ref } from 'vue'

import { formatBytes, isStorageDurable, storageUsage } from '@/services/pwa/storage'

const usage = ref<number | null>(null)
const durable = ref(false)

onMounted(async () => {
  ;[usage.value, durable.value] = await Promise.all([storageUsage(), isStorageDurable()])
})
</script>

<template>
  <p v-if="usage !== null" class="usage">
    Place occupée sur cet appareil&nbsp;: <b>{{ formatBytes(usage) }}</b
    >.
    {{
      durable
        ? 'Ton navigateur garde ces données même quand la place manque.'
        : 'Ton navigateur peut effacer ces données si la place manque.'
    }}
  </p>
</template>

<style scoped>
.usage {
  margin: 0;
  color: var(--muted);
  font-size: var(--text-14);
}
</style>
