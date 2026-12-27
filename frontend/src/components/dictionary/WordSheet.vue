<script setup lang="ts">
// Carte d'un mot du dictionnaire, ouverte depuis une recherche ou depuis le carnet : la carte de
// l'activité Mots, avec de quoi écouter le mot et sa phrase, et l'étoile du carnet. Rien à dire
// ici : la carte se consulte, elle n'écrit aucun mot dit.
import { computed } from 'vue'

import SentenceCard from '@/activities/SentenceCard.vue'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import { SpeakButton } from '@/components/voice'
import { dictionaryDeck, REGISTER_LABELS, type VocabularyWord } from '@/core/dictionary'
import { utterance } from '@/core/sentence'

import NotebookStar from './NotebookStar.vue'

/** Mot montré. */
const props = defineProps<{ word: VocabularyWord | null }>()
const open = defineModel<boolean>('open', { default: false })

const deck = computed(() => (props.word ? dictionaryDeck([props.word]) : null))
const card = computed(() => deck.value?.words[0])
const badge = computed(() => (props.word && REGISTER_LABELS[props.word.register]) || undefined)
const phrase = computed(() => (card.value ? utterance(card.value).text : ''))
</script>

<template>
  <BottomSheet v-model:open="open" title="Carte du mot">
    <!-- Fermée, la feuille n'a plus de bouton d'écoute : une lecture en cours s'arrête -->
    <template v-if="open && deck && card">
      <SentenceCard :key="card.id" :word="card" :level="deck.level" :badge="badge">
        <template #action><NotebookStar :word-id="card.id" /></template>
      </SentenceCard>
      <div class="listen" role="group" aria-label="Écouter la phrase">
        <SpeakButton :text="phrase" label="La phrase" variant="pill" />
        <SpeakButton :text="phrase" speed="slow" variant="pill" />
      </div>
    </template>
  </BottomSheet>
</template>

<style scoped>
.listen {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}

.listen :deep(.speak) {
  background: var(--sunk);
}
</style>
