<script setup lang="ts">
// Indicatif radio de l'apprenant, en tête d'un thème qui le dit (voir docs/architecture.md,
// « Indicatif radio »). À la première ouverture : le choix, sans rien bloquer, celui par défaut
// déjà sélectionné. Ensuite : un rappel d'une ligne, avec un lien vers les réglages.
import { computed, ref } from 'vue'

import BpButton from '@/components/ui/BpButton.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import { toast } from '@/components/ui/toasts'
import { FLIGHTS, hasChosenFlight, resolveFlight } from '@/core/callsign'
import { useProfileStore } from '@/stores/profile'

const store = useProfileStore()

const options = FLIGHTS.map(({ id, name }) => ({ value: id, label: name }))
const picked = ref(resolveFlight(store.profile?.callsign).id)
const chosen = computed(() => hasChosenFlight(store.profile ?? {}))
const name = computed(
  () => resolveFlight(chosen.value ? store.profile?.callsign : picked.value).name,
)
const busy = ref(false)

async function confirm(): Promise<void> {
  if (busy.value) return
  busy.value = true
  try {
    await store.save({ callsign: picked.value })
  } catch {
    toast("Ton indicatif n'a pas pu être enregistré. Réessaie.", { tone: 'bad' })
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <p v-if="store.profile && chosen" class="reminder">
    <span
      >Ton indicatif : <b lang="en">{{ name }} one</b></span
    >
    <RouterLink :to="{ name: 'settings', hash: '#indicatif' }">Changer</RouterLink>
  </p>
  <section v-else-if="store.profile" class="callsign" aria-labelledby="h-callsign">
    <h2 id="h-callsign">Choisis ton indicatif</h2>
    <p>C'est ton nom à la radio. Tu pourras en changer dans les réglages.</p>
    <SegmentedControl v-model="picked" label="Indicatif" :options="options" />
    <BpButton block :disabled="busy" @click="confirm"
      ><span
        >Je suis <span lang="en">{{ name }} one</span></span
      ></BpButton
    >
  </section>
</template>

<style scoped>
.reminder {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 0;
}

.reminder a {
  display: inline-flex;
  align-items: center;
  min-height: var(--tap);
  font-weight: 700;
  color: var(--lagoon);
}

.callsign {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border-radius: var(--r-m);
  background: var(--sunk);
}

h2 {
  font-size: 24px;
}

.callsign p {
  margin: 0;
}
</style>
