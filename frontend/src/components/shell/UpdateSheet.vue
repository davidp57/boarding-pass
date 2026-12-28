<script setup lang="ts">
// Feuille de l'accueil : une nouvelle version attend (`services/pwa/register.ts`). Elle ne vit que
// sur l'accueil, donc une version arrivée pendant un exercice s'annonce au retour. Elle attend que
// toute autre feuille soit fermée. Fermée sans mettre à jour, elle ne revient qu'à la prochaine
// ouverture de l'app.
import { computed, ref, watchEffect } from 'vue'

import BottomSheet from '@/components/ui/BottomSheet.vue'
import BpButton from '@/components/ui/BpButton.vue'
import { sheetOpen } from '@/components/ui/toasts'
import {
  applyUpdate,
  updateAvailable,
  updatePostponed,
  updateStalled,
  updating,
} from '@/services/pwa/register'

import UpdateStalled from './UpdateStalled.vue'

const shown = ref(false)
const open = computed({
  get: () => shown.value,
  set: (value: boolean) => {
    shown.value = value
    if (!value) updatePostponed.value = true
  },
})

watchEffect(() => {
  if (updateAvailable.value && !updatePostponed.value && !sheetOpen.value) shown.value = true
})
</script>

<template>
  <BottomSheet v-model:open="open" title="Une nouvelle version est prête">
    <p>La mise à jour prend quelques secondes, ta progression est gardée.</p>
    <UpdateStalled v-if="updateStalled" />
    <BpButton :loading="updating" @click="applyUpdate">{{
      updating ? 'Mise à jour en cours…' : 'Mettre à jour'
    }}</BpButton>
    <BpButton variant="ghost" block :disabled="updating" @click="open = false">Plus tard</BpButton>
  </BottomSheet>
</template>

<style scoped>
p {
  margin: 0;
}
</style>
