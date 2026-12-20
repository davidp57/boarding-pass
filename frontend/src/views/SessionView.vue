<script setup lang="ts">
// Séance de 10 minutes : écran d'attente. La séance composée (révisions, mots nouveaux, quiz,
// dialogue, production orale) arrive avec son propre lot ; en attendant, il mène aux thèmes.
import { computed } from 'vue'

import { BpButton, IconButton, StepsBar } from '@/components/ui'
import { useGameStore } from '@/stores/game'

const game = useGameStore()
const due = computed(() => game.state?.dueReviews.length ?? 0)

const steps = [
  'Tes révisions du jour',
  '3 à 5 mots nouveaux',
  'Un quiz d’écoute',
  'Un dialogue à trous ou une scène',
  'Une dernière phrase à dire',
]
</script>

<template>
  <header class="top">
    <IconButton icon="close" label="Quitter la séance" :to="{ name: 'home' }" />
    <StepsBar :total="steps.length" :current="1" />
  </header>
  <div class="body">
    <h1>Ta séance se prépare</h1>
    <p class="lead">
      Bientôt, ce bouton enchaînera tout seul cinq étapes en dix minutes. En attendant, choisis une
      activité dans tes thèmes.
    </p>
    <ol class="plan">
      <li v-for="(step, index) in steps" :key="step">
        <span class="num" aria-hidden="true">{{ index + 1 }}</span>
        <span>{{ step }}</span>
        <small v-if="index === 0 && due">{{ due }} à revoir aujourd’hui</small>
      </li>
    </ol>
    <div class="actions">
      <BpButton :to="{ name: 'themes' }">Choisir une activité</BpButton>
      <BpButton variant="ghost" block :to="{ name: 'home' }">Retour à l’accueil</BpButton>
    </div>
  </div>
</template>

<style scoped>
.top {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px var(--gutter);
}

.body {
  flex: 1;
  padding: 4px var(--gutter) 24px;
  display: flex;
  flex-direction: column;
  gap: var(--gap);
}

h1 {
  font-size: 34px;
}

.lead {
  margin: 0;
  color: var(--muted);
}

.plan {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.plan li {
  display: grid;
  grid-template-columns: 32px 1fr;
  align-items: center;
  column-gap: 12px;
  padding: 10px 14px;
  border-radius: var(--r-m);
  background: var(--sunk);
  font-weight: 600;
}

.plan small {
  grid-column: 2;
  color: var(--lagoon);
  font-weight: 700;
}

.num {
  grid-row: span 2;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-family: var(--f-display);
  font-weight: 800;
  font-size: 18px;
  border: 2px solid var(--line);
}

.actions {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: var(--gap-s);
}
</style>
