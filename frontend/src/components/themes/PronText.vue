<script setup lang="ts">
// Prononciation approchée selon le niveau joué (`core/levels.ts`, `pronDisplay`) :
// affichée en débutant ; en intermédiaire, cachée derrière un bouton « Prononciation » qui
// l'affiche ; rien en avancé. Elle se recache quand le texte change (mot suivant).
// Usage : <PronText :text="word.pron" :level="theme.level" />.
// Ne pas la placer dans un autre bouton : en intermédiaire, elle en est un.
import { computed, ref, watch } from 'vue'

import { pronDisplay, type LevelId } from '@/core/levels'

const props = defineProps<{ text?: string; level: LevelId }>()

const display = computed(() => (props.text ? pronDisplay(props.level) : 'none'))
const open = ref(false)
watch(
  () => props.text,
  () => (open.value = false),
)
</script>

<template>
  <span v-if="display === 'shown' || (display === 'hidden' && open)" class="pron">{{ text }}</span>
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
  font-size: var(--text-14);
  font-weight: 700;
}
</style>
