<script setup lang="ts">
// Barre du haut d'un écran : bouton retour facultatif, titre, actions à droite (slot `actions`).
// Sans titre, le slot par défaut prend la place (la barre d'étapes d'une séance, par exemple).
import type { RouteLocationRaw } from 'vue-router'

import IconButton from './IconButton.vue'

withDefaults(defineProps<{ title?: string; back?: RouteLocationRaw; backLabel?: string }>(), {
  title: undefined,
  back: undefined,
  backLabel: 'Retour',
})
</script>

<template>
  <header class="top">
    <IconButton v-if="back" icon="back" :label="backLabel" :to="back" />
    <h1 v-if="title">{{ title }}</h1>
    <slot />
    <div v-if="$slots.actions" class="actions"><slot name="actions" /></div>
  </header>
</template>

<style scoped>
.top {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px var(--gutter);
}

h1 {
  flex: 1;
  font-size: var(--text-32);
}

.actions {
  display: flex;
  gap: 8px;
  margin-inline-start: auto;
}
</style>
