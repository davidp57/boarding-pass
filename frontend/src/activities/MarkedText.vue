<script setup lang="ts">
// Phrase anglaise affichée en morceaux, les mots qui manquaient à la dernière tentative marqués
// (`core/missing.ts`) : couleur et pointillés, la couleur seule ne suffit pas. Le micro les annonce
// au lecteur d'écran. Un morceau `strong` (mot appris, trou d'un dialogue) garde sa propre marque.
// Sur un fond coloré, l'activité règle `--missing-ink` et `--missing-ground`.
// L'activité donne son style au `mark` d'un morceau `strong`, par `:deep(mark)`.
import { computed } from 'vue'

import { markMissing } from '@/core/missing'

const props = defineProps<{
  parts: readonly { text: string; strong?: boolean }[]
  missing: readonly number[]
}>()

const marked = computed(() => {
  const pieces = markMissing(
    props.parts.map((part) => part.text),
    props.missing,
  )
  return props.parts.map((part, index) => ({
    strong: part.strong,
    pieces: pieces.filter((piece) => piece.part === index),
  }))
})
</script>

<template>
  <component :is="part.strong ? 'mark' : 'span'" v-for="(part, n) in marked" :key="n"
    ><template v-for="(piece, k) in part.pieces" :key="k"
      ><span v-if="piece.missing" class="missing">{{ piece.text }}</span
      ><template v-else>{{ piece.text }}</template></template
    ></component
  >
</template>

<style scoped>
.missing {
  background: var(--missing-ground, none);
  color: var(--missing-ink, var(--bad));
  text-decoration: underline 3px dotted var(--missing-ink, var(--bad));
  text-decoration-skip-ink: none;
  text-underline-offset: 4px;
}
</style>
