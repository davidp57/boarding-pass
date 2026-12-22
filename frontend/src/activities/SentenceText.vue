<script setup lang="ts">
// La phrase d'exemple d'un mot, le mot appris mis en valeur : couleur et trait, la couleur seule ne
// suffit pas. Une expression qui se dit seule (`utterance`, `core/sentence.ts`) n'a rien à souligner.
// Sur un fond coloré, l'activité règle `--mark-ink` et `--mark-line`.
import { computed } from 'vue'

import { utterance, type DeckWord } from '@/core/sentence'

const props = defineProps<{ word: DeckWord }>()
const saying = computed(() => utterance(props.word))
</script>

<template>
  <p lang="en">
    <template v-if="saying.parts"
      >{{ saying.parts[0] }}<mark>{{ saying.parts[1] }}</mark
      >{{ saying.parts[2] }}</template
    >
    <template v-else>{{ saying.text }}</template>
  </p>
</template>

<style scoped>
mark {
  background: none;
  color: var(--mark-ink, var(--tangerine-ink));
  text-decoration: underline 3px var(--mark-line, var(--tangerine));
  text-underline-offset: 4px;
}
</style>
