<script setup lang="ts">
// Avancement d'une activité, au bout de sa ligne : « Nouveau », « En cours » ou « Fait », avec un
// chiffre quand il existe (« 12 sur 26 »). Tout vient de `themeProgress` (`core/theme-progress.ts`).
import type { ActivityProgress, ProgressStatus } from '@/core/theme-progress'

defineProps<{ progress: ActivityProgress }>()

const LABELS: Record<ProgressStatus, string> = {
  new: 'Nouveau',
  started: 'En cours',
  done: 'Fait',
}
</script>

<template>
  <span class="progress" :class="`progress--${progress.status}`">
    {{ LABELS[progress.status] }}
    <small v-if="progress.count && progress.status !== 'new'"
      >{{ progress.count.done }} sur {{ progress.count.total }}</small
    >
  </span>
</template>

<style scoped>
.progress {
  margin-left: auto;
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  font-weight: 700;
  font-size: var(--text-14);
  line-height: 1.25;
  color: var(--muted);
  white-space: nowrap;
}

.progress--started {
  color: var(--tangerine-ink);
}

.progress--done {
  color: var(--lagoon);
}

small {
  font-size: var(--text-13);
  font-weight: 600;
  color: var(--muted);
}
</style>
