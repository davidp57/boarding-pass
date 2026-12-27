<script setup lang="ts">
// Séance en pause : où elle en est, et de quoi la reprendre. Rien à l'écran sans séance en pause.
// « Reprendre » est alors le bouton principal : la page passe le sien en secondaire.
import { computed } from 'vue'

import BpButton from '@/components/ui/BpButton.vue'

import { useSavedSession } from './useSavedSession'

const { saved } = useSavedSession()
const place = computed(() =>
  saved.value ? `Étape ${saved.value.done.length + 1} sur ${saved.value.plan.steps.length}` : '',
)
</script>

<template>
  <section v-if="saved" class="resume" aria-labelledby="h-resume">
    <div>
      <h2 id="h-resume">Ta séance est en pause</h2>
      <p>{{ place }}. Tu peux la reprendre jusqu’à ce soir.</p>
    </div>
    <BpButton :to="{ name: 'session', query: { reprise: '1' } }"> Reprendre ma séance </BpButton>
  </section>
</template>

<style scoped>
.resume {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border-radius: var(--r-m);
  background: var(--sunk);
}

h2 {
  font-size: var(--text-24);
}

p {
  margin: 0;
  color: var(--muted);
}
</style>
