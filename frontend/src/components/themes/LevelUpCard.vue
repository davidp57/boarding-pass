<script setup lang="ts">
// Proposition de monter de niveau (BIZ-024) : le thème `offer.themeId` est maîtrisé à son niveau.
// Trois réponses : passer ce thème au niveau suivant, monter tout le profil (seulement s'il est au
// niveau maîtrisé), ou « Pas maintenant », qui ne revient qu'au niveau suivant.
// Usage : <LevelUpCard :offer="offer" />, avec `offer` de `useLevelUps()`.
import { computed, ref } from 'vue'

import BpButton from '@/components/ui/BpButton.vue'
import { destination } from '@/components/themes/departures'
import { getThemeFile } from '@/content/themes'
import { LEVEL_CODES, LEVEL_LABELS } from '@/core/levels'
import type { LevelUpOffer } from '@/core/mastery'

import { useLevelUps } from './levelUp'

const props = defineProps<{ offer: LevelUpOffer }>()

const { acceptTheme, acceptProfile, dismiss } = useLevelUps()
const busy = ref(false)

const place = computed(() => {
  const title = getThemeFile(props.offer.themeId, {})?.title
  return title ? destination(title) : props.offer.themeId
})
const from = computed(() => LEVEL_LABELS[props.offer.from].toLowerCase())
const to = computed(() => LEVEL_LABELS[props.offer.to].toLowerCase())

async function run(action: (offer: LevelUpOffer) => Promise<void>): Promise<void> {
  if (busy.value) return
  busy.value = true
  try {
    await action(props.offer)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="level-up" :aria-label="`Monter de niveau : ${place}`">
    <p class="tag">{{ LEVEL_CODES[offer.from] }} → {{ LEVEL_CODES[offer.to] }}</p>
    <p class="title">{{ place }} : niveau {{ from }} maîtrisé !</p>
    <p class="text">Tu peux passer ce thème en {{ to }}. Rien ne presse : c’est toi qui choisis.</p>
    <div class="actions">
      <BpButton block :disabled="busy" @click="run(acceptTheme)"
        >Passer ce thème en {{ to }}</BpButton
      >
      <BpButton
        v-if="offer.profileToo"
        variant="ghost"
        block
        :disabled="busy"
        @click="run(acceptProfile)"
        >Passer tout mon profil en {{ to }}</BpButton
      >
      <BpButton variant="link" block :disabled="busy" @click="run(dismiss)"
        >Pas maintenant</BpButton
      >
    </div>
  </section>
</template>

<style scoped>
.level-up {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 14px 16px;
  border-radius: var(--r-m);
  border: 2px solid var(--sun);
  background: color-mix(in srgb, var(--sun) 12%, transparent);
}

.tag {
  margin: 0;
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-15);
  color: var(--muted);
  letter-spacing: 0.04em;
}

.title {
  margin: 0;
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-22);
  line-height: 1.1;
}

.text {
  margin: 0;
  font-size: var(--text-15);
}

.actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 6px;
}
</style>
