<script setup lang="ts">
// Prononciation approchée selon le niveau joué (`core/levels.ts`, `pronDisplay`) :
// affichée en débutant ; en intermédiaire, cachée derrière un bouton « Prononciation » qui
// l'affiche ; rien en avancé. Elle se recache quand le texte change (mot suivant).
// Usage : <PronText :text="word.pron" :level="theme.level" /> ; `sep` ajoute « · » après le texte
// affiché, pour une ligne « prononciation · traduction ».
// Ne pas la placer dans un autre bouton : en intermédiaire, elle en est un.
import { computed, ref, watch } from 'vue'

import { pronDisplay, type LevelId } from '@/core/levels'

const props = withDefaults(defineProps<{ text?: string; level: LevelId; sep?: boolean }>(), {
  text: undefined,
  sep: false,
})

const display = computed(() => (props.text ? pronDisplay(props.level) : 'none'))
const open = ref(false)
watch(
  () => props.text,
  () => (open.value = false),
)
</script>

<template>
  <template v-if="display === 'shown' || (display === 'hidden' && open)">
    <span class="pron">{{ text }}</span
    ><template v-if="sep"> · </template>
  </template>
  <button
    v-else-if="display === 'hidden'"
    type="button"
    class="pron-reveal"
    :aria-expanded="false"
    @click.stop="open = true"
  >
    Prononciation
  </button>
</template>

<style scoped>
.pron-reveal {
  display: inline-flex;
  align-items: center;
  min-height: 36px;
  padding: 0 12px;
  margin: 2px 4px 2px 0;
  border-radius: var(--r-pill);
  border: 2px dashed var(--line);
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
}
</style>
