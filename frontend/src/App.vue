<script setup lang="ts">
import { RouterView } from 'vue-router'

import LiveAnnouncer from '@/components/ui/LiveAnnouncer.vue'
import ToastHost from '@/components/ui/ToastHost.vue'
</script>

<template>
  <RouterView />
  <ToastHost />
  <LiveAnnouncer />
</template>
