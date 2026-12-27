<script setup lang="ts">
// Contenu en cours de chargement, ou qui n'est pas arrivé.
// Usage : <LoadState v-if="status !== 'ready'" :failed="status === 'failed'" :retry="retry" />
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

import { announce } from './announcer'
import BpButton from './BpButton.vue'

const { failed = false, retry } = defineProps<{
  failed?: boolean
  /** Le bouton tourne jusqu'à la fin de l'essai. */
  retry: () => Promise<void> | void
}>()

const FAILURE = 'Le contenu n’a pas pu se charger. Vérifie ta connexion, puis réessaie.'

// Même délai que l'affichage : un contenu déjà en cache arrive avant, et rien ne s'annonce
const WAIT_MS = 300
let waiting: ReturnType<typeof setTimeout> | undefined
onMounted(() => {
  if (!failed) waiting = setTimeout(() => !failed && announce('Chargement…'), WAIT_MS)
})
let mounted = true
onBeforeUnmount(() => {
  mounted = false
  clearTimeout(waiting)
})

const busy = ref(false)
async function again(): Promise<void> {
  busy.value = true
  try {
    await retry()
  } finally {
    busy.value = false
    // Le premier échec est dit par `role="alert"` ; ici, le message n'a pas changé à l'écran
    await nextTick()
    if (mounted && failed) announce(FAILURE)
  }
}
</script>

<template>
  <!-- `busy` : pendant l'essai, le bouton reste en place au lieu de laisser le texte d'attente -->
  <div v-if="failed || busy" class="load-state">
    <p role="alert">{{ FAILURE }}</p>
    <BpButton :loading="busy" @click="again">Réessayer</BpButton>
  </div>
  <p v-else class="load-state waiting">Chargement…</p>
</template>

<style scoped>
.load-state {
  display: flex;
  flex-direction: column;
  gap: var(--gap);
  margin: 0;
  color: var(--muted);
}

.load-state p {
  margin: 0;
}

/* Depuis le cache, le contenu arrive en quelques millisecondes : le texte n'a pas à clignoter */
.waiting {
  animation: appear 0.2s 0.3s backwards;
}

@keyframes appear {
  from {
    opacity: 0;
  }
}
</style>
