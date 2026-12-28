<script setup lang="ts">
// Icônes au trait de la maquette (24 × 24, trait 2,2). Décoratives : le texte voisin ou
// l'`aria-label` du bouton porte le sens.
import { computed } from 'vue'

import { ICONS, type IconDef, type IconName } from './icons'

const props = withDefaults(defineProps<{ name: IconName; size?: number }>(), { size: 24 })
const icon = computed<IconDef>(() => ICONS[props.name])
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    :fill="icon.fill ? 'currentColor' : 'none'"
    :stroke="icon.fill ? 'none' : 'currentColor'"
    stroke-width="2.2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path v-for="(d, i) in icon.paths" :key="i" :d="d" />
  </svg>
</template>
