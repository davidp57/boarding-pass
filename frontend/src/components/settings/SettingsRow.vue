<script setup lang="ts">
// Ligne de la page d'entrée des réglages : un lien vers une sous-page, avec la valeur courante.
import type { RouteLocationRaw } from 'vue-router'

import BpIcon from '@/components/ui/BpIcon.vue'

defineProps<{ title: string; value: string; to: RouteLocationRaw }>()
</script>

<template>
  <RouterLink class="row" :to="to">
    <span class="txt">
      <span class="title">{{ title }}</span>
      <small>{{ value }}</small>
    </span>
    <BpIcon name="back" :size="20" class="chevron" aria-hidden="true" />
  </RouterLink>
</template>

<style scoped>
.row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 64px;
  padding: 10px 14px;
  border-radius: var(--r-m);
  background: var(--sunk);
  color: var(--ink);
  text-decoration: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}

.txt {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.title {
  font-family: var(--f-display);
  font-size: var(--text-22);
  font-weight: 800;
  line-height: 1.15;
}

small {
  color: var(--muted);
  font-size: var(--text-14);
  font-weight: 400;
  overflow-wrap: anywhere;
}

.chevron {
  flex: none;
  color: var(--muted);
  transform: scaleX(-1);
}
</style>
