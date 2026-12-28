<script setup lang="ts">
// Liste de mots du dictionnaire (résultats d'une recherche, carnet) : un appui ouvre la carte.
import { computed } from 'vue'

import BpIcon from '@/components/ui/BpIcon.vue'
import { dictionaryKey, REGISTER_LABELS, type VocabularyWord } from '@/core/dictionary'
import { accorder } from '@/core/state'
import { useGameStore } from '@/stores/game'
import { useProfileStore } from '@/stores/profile'

defineProps<{ words: readonly VocabularyWord[]; label: string }>()
const emit = defineEmits<{ open: [word: VocabularyWord] }>()

const game = useGameStore()
const profile = useProfileStore()
const kept = computed(() => new Set(game.state?.notebook))
const fr = (text: string) => accorder(text, profile.profile?.genre ?? 'neutre')
</script>

<template>
  <ul class="word-list" :aria-label="label">
    <li v-for="word in words" :key="word.id">
      <button type="button" @click="emit('open', word)">
        <span class="txt">
          <strong lang="en">{{ word.en }}</strong>
          <small>{{ fr(word.fr) }}</small>
        </span>
        <span v-if="REGISTER_LABELS[word.register]" class="tag">{{
          REGISTER_LABELS[word.register]
        }}</span>
        <span v-if="kept.has(dictionaryKey(word.id))" class="kept">
          <BpIcon name="star-full" :size="18" />
          <span class="sr-only">Dans le carnet</span>
        </span>
      </button>
    </li>
  </ul>
</template>

<style scoped>
.word-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.word-list button {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: var(--tap-main);
  padding: 8px 14px;
  border-radius: var(--r-m);
  border: 2px solid var(--line);
  background: var(--surface);
  color: inherit;
  text-align: left;
}

.txt {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow-wrap: anywhere;
}

.txt strong {
  font-family: var(--f-display);
  font-size: var(--text-22);
  line-height: 1.1;
}

.txt small {
  color: var(--muted);
  font-size: var(--text-15);
}

.tag {
  flex: none;
  padding: 1px 10px;
  border-radius: var(--r-pill);
  background: var(--sun);
  color: var(--on-bright);
  font-weight: 800;
  font-size: var(--text-14);
}

.kept {
  flex: none;
  display: grid;
  color: var(--tangerine-ink);
}
</style>
