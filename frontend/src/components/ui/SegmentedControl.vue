<script setup lang="ts" generic="T extends string">
// Choix exclusif en pastilles (genre, voix, niveau). Un groupe de boutons à bascule :
// le choix courant porte `aria-pressed`, bordure visa comme dans la maquette.
// Usage : <SegmentedControl v-model="voice" label="Voix" :options="[{ value: 'en-US', label: 'Américaine' }]" />
// Une option `disabled` est grisée et ne se touche pas ; `note` s'écrit en petit sous le libellé.

import type { SegmentOption } from './types'

defineProps<{ label: string; options: SegmentOption<T>[] }>()
const model = defineModel<T>({ required: true })
</script>

<template>
  <div class="seg" role="group" :aria-label="label">
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      :aria-pressed="model === option.value"
      :disabled="option.disabled"
      @click="model = option.value"
    >
      {{ option.label }}<small v-if="option.note">{{ option.note }}</small>
    </button>
  </div>
</template>

<style scoped>
.seg {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.seg button {
  min-height: var(--tap);
  padding: calc(var(--text-grow) * 0.3) 14px;
  border-radius: var(--r-pill);
  border: 2px solid var(--line);
  background: transparent;
  font-size: var(--text-15);
  font-weight: 700;
}

.seg button small {
  display: block;
  font-size: var(--text-12);
  font-weight: 600;
  line-height: 1;
}

.seg button:disabled {
  border-style: dashed;
  color: var(--muted);
  opacity: 0.7;
}

.seg button[aria-pressed='true'] {
  border-color: var(--visa);
  color: var(--visa);
  background: color-mix(in srgb, var(--visa) 10%, transparent);
}
</style>
