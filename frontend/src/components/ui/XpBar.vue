<script setup lang="ts">
// Barre d'XP (ou de progression) en dégradé lagon. Au montage, elle se remplit depuis zéro
// (`t-slow`) ; ensuite chaque changement de `value` glisse vers la nouvelle valeur.
// Sous « animations réduites », elle affiche directement la valeur.
import { computed, onMounted, ref } from 'vue'

import { prefersReducedMotion } from '@/design/motion'

const props = withDefaults(
  defineProps<{
    value: number
    max: number
    min?: number
    /** Nom de la barre pour les lecteurs d'écran (« Progression du niveau »). */
    label: string
    /** Texte lu à la place des nombres bruts (« 160 XP sur 200 »). */
    valueText?: string
    /** Remplissage depuis zéro au montage. */
    animateIn?: boolean
    size?: 'm' | 's'
  }>(),
  { min: 0, animateIn: true, size: 'm', valueText: undefined },
)

const ready = ref(!props.animateIn || prefersReducedMotion())

const percent = computed(() => {
  const span = props.max - props.min
  if (span <= 0) return 0
  return Math.min(100, Math.max(0, ((props.value - props.min) / span) * 100))
})

onMounted(() => {
  if (ready.value) return
  // Deux images : la largeur à zéro est peinte avant que la transition parte
  requestAnimationFrame(() => requestAnimationFrame(() => (ready.value = true)))
})
</script>

<template>
  <div
    class="xp-bar"
    :class="`xp-bar--${size}`"
    role="progressbar"
    :aria-label="label"
    :aria-valuemin="min"
    :aria-valuemax="max"
    :aria-valuenow="value"
    :aria-valuetext="valueText"
  >
    <i :style="{ width: `${ready ? percent : 0}%` }" />
  </div>
</template>

<style scoped>
.xp-bar {
  height: 16px;
  border-radius: var(--r-pill);
  background: var(--sunk);
  overflow: hidden;
}

.xp-bar--s {
  height: 8px;
}

.xp-bar i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--lagoon), var(--lagoon-bright));
  transition: width var(--t-slow) var(--ease-out);
}
</style>
