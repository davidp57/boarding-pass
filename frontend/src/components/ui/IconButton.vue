<script setup lang="ts">
// Bouton rond de 44 px avec une seule icône (quitter, retour, réglages). `label` est obligatoire :
// c'est lui que lit le lecteur d'écran.
import { RouterLink, type RouteLocationRaw } from 'vue-router'

import BpIcon from './BpIcon.vue'
import type { IconName } from './icons'

defineProps<{ icon: IconName; label: string; to?: RouteLocationRaw }>()
</script>

<template>
  <RouterLink v-if="to" :to="to" class="icon-btn" :aria-label="label">
    <BpIcon :name="icon" :size="22" />
  </RouterLink>
  <button v-else type="button" class="icon-btn" :aria-label="label">
    <BpIcon :name="icon" :size="22" />
  </button>
</template>

<style scoped>
.icon-btn {
  /* Même rendu en lien : rien à sélectionner, comme tout bouton (base.css) */
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  flex: none;
  width: var(--tap);
  height: var(--tap);
  border-radius: 50%;
  border: 0;
  background: var(--sunk);
  color: var(--ink);
  display: grid;
  place-items: center;
}
</style>
