<script setup lang="ts">
// Carte d'un mot à dire dans sa phrase d'exemple : le mot, la phrase et leurs traductions se lisent
// d'un coup, le mot mis en valeur dans la phrase. Une expression qui se dit seule (`utterance`,
// `core/sentence.ts`) n'a pas de phrase en dessous : c'est elle, la phrase.
import { computed } from 'vue'

import PronText from '@/components/themes/PronText.vue'
import { SpeakButton } from '@/components/voice'
import type { LevelId } from '@/core/levels'
import { utterance, type DeckWord } from '@/core/sentence'

import MarkedText from './MarkedText.vue'
import SentenceText from './SentenceText.vue'
import { useActivity } from './shared'

const props = withDefaults(
  defineProps<{
    word: DeckWord
    /** Règle l'affichage de la prononciation figurée. */
    level: LevelId
    /** Étiquette du mot (« UK », « US »…). */
    badge?: string
    /** Boutons qui lisent le mot seul ; faux quand l'app lit déjà la phrase (shadowing). */
    listen?: boolean
    /** Mots manquants à marquer dans la phrase (`core/missing.ts`). */
    missing?: readonly number[]
  }>(),
  { badge: undefined, listen: true, missing: () => [] },
)

const { fr } = useActivity()
const parts = computed(() => utterance(props.word).parts)
</script>

<template>
  <section class="card" tabindex="-1" aria-labelledby="card-word">
    <div class="head">
      <h2
        id="card-word"
        class="card-en"
        :class="{ long: word.en.length > 11, longest: word.en.length > 24 }"
        lang="en"
      >
        <template v-if="parts">{{ word.en }}</template>
        <MarkedText v-else :parts="[{ text: word.en }]" :missing="missing" />
      </h2>
      <!-- Une expression qui se dit seule s'écoute déjà au-dessus du micro -->
      <div v-if="parts && listen" class="word-audio" role="group" aria-label="Écouter le mot">
        <SpeakButton :text="word.en" variant="icon" label="Écouter le mot" />
        <SpeakButton :text="word.en" speed="slow" variant="icon" label="Écouter le mot lentement" />
      </div>
    </div>
    <div class="meaning">
      <div>
        <div class="notes">
          <PronText :text="word.pron" :level="level" />
          <span v-if="badge" class="badge">{{ badge }}</span>
        </div>
        <p class="card-fr">{{ fr(word.fr) }}</p>
      </div>
      <!-- Bouton de la carte (étoile du carnet), à côté du sens : la carte ne grandit pas -->
      <slot name="action" />
    </div>
    <div v-if="parts" class="sentence" :class="{ long: word.example.en.length > 45 }">
      <SentenceText class="sentence-en" :word="word" :missing="missing" />
      <p class="sentence-fr">{{ fr(word.example.fr) }}</p>
    </div>
  </section>
</template>

<style scoped>
/* La phrase à dire : tout se lit d'un coup, sans retourner la carte */
.card {
  padding: 12px 16px;
  border: 2px solid var(--line);
  border-radius: var(--r-l);
  background: var(--surface);
  box-shadow: var(--shadow-ticket);
  outline: none;
}

.meaning {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.meaning > div {
  flex: 1;
}

.notes {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 12px;
}

.badge {
  padding: 1px 10px;
  border-radius: var(--r-pill);
  background: var(--sun);
  color: var(--on-bright);
  font-weight: 800;
  font-size: var(--text-14);
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.card-en {
  margin: 0;
  font-family: var(--f-display);
  font-weight: 800;
  font-size: clamp(var(--text-30), 10vw, var(--text-40));
  line-height: 1;
  overflow-wrap: anywhere;
  min-width: 0;
}

/* Une expression longue (« what do you do for a living? ») laisse sa place à la phrase */
.card-en.long {
  font-size: clamp(var(--text-24), 7.5vw, var(--text-30));
}

.card-en.longest {
  font-size: var(--text-23);
}

.sentence.long .sentence-en {
  font-size: var(--text-20);
}

.sentence.long .sentence-fr {
  font-size: var(--text-15);
  line-height: 1.35;
}

.word-audio {
  display: flex;
  flex: none;
  gap: 8px;
}

.card :deep(.pron) {
  margin-top: 0;
  font-size: var(--text-18);
}

.card-fr {
  margin: 4px 0 0;
  color: var(--muted);
  font-size: var(--text-17);
}

.sentence {
  margin-top: 10px;
  padding: 10px 14px;
  border-radius: var(--r-m);
  background: var(--sunk);
}

.sentence p {
  margin: 0;
}

.sentence-en {
  font-size: var(--text-22);
  font-weight: 700;
  line-height: 1.25;
}

.sentence .sentence-fr {
  margin-top: 4px;
  color: var(--muted);
}
</style>
