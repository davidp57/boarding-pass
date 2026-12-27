<script setup lang="ts">
import { RouterView } from 'vue-router'

import LiveAnnouncer from '@/components/ui/LiveAnnouncer.vue'
import LoadState from '@/components/ui/LoadState.vue'
import ToastHost from '@/components/ui/ToastHost.vue'
import { page, screenLost } from '@/services/pwa/chunks'
</script>

<template>
  <LoadState v-if="screenLost" class="lost" failed :retry="page.reload" />
  <RouterView v-else />
  <ToastHost />
  <LiveAnnouncer />
</template>

<style scoped>
.lost {
  padding: 40px var(--gutter);
}
</style>
