<script setup lang="ts">
// La phrase d'exemple d'un mot, le mot appris mis en valeur : couleur et trait, la couleur seule ne
// suffit pas. Une expression qui se dit seule (`utterance`, `core/sentence.ts`) n'a rien à souligner.
// Les mots qui manquaient à la dernière tentative (`missing`) sont marqués autrement.
// Sur un fond coloré, l'activité règle `--mark-ink` et `--mark-line`.
import { computed } from 'vue'

import { utterance, type DeckWord } from '@/core/sentence'

import MarkedText from './MarkedText.vue'

const props = withDefaults(defineProps<{ word: DeckWord; missing?: readonly number[] }>(), {
  missing: () => [],
})
const parts = computed(() => {
  const { parts, text } = utterance(props.word)
  if (!parts) return [{ text }]
  return parts.map((text, index) => ({ text, strong: index === 1 }))
})
</script>

<template>
  <p lang="en">
    <MarkedText :parts="parts" :missing="missing" />
  </p>
</template>

<style scoped>
:deep(mark) {
  background: none;
  color: var(--mark-ink, var(--tangerine-ink));
  text-decoration: underline 3px var(--mark-line, var(--tangerine));
  text-underline-offset: 4px;
}
</style>
