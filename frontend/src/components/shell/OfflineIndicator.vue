<script setup lang="ts">
// Bandeau « Hors ligne, N actions en attente », en haut de l'écran. Il n'apparaît que lorsque l'appareil
// est hors ligne, ou quand la synchro bute (« Réessayer » relance l'envoi).
// Un journal plein ne se règle pas en réessayant : il renvoie vers la personne qui gère l'app.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import BpIcon from '@/components/ui/BpIcon.vue'
import { useGameStore } from '@/stores/game'

const game = useGameStore()
const online = ref(typeof navigator === 'undefined' ? true : navigator.onLine)
const retrying = ref(false)

function update(): void {
  online.value = navigator.onLine
}

onMounted(() => {
  window.addEventListener('online', update)
  window.addEventListener('offline', update)
})

onBeforeUnmount(() => {
  window.removeEventListener('online', update)
  window.removeEventListener('offline', update)
})

const offline = computed(() => !online.value || game.syncStatus === 'offline')
const failing = computed(() => !offline.value && game.syncStatus === 'error')

const full = computed(() => !offline.value && game.syncStatus === 'full')

const pending = computed(() => {
  const n = game.pendingCount
  if (n === 0) return ''
  return `${n} action${n > 1 ? 's' : ''} en attente`
})

const text = computed(() => {
  if (offline.value) return pending.value ? `Hors ligne, ${pending.value}` : 'Hors ligne'
  if (full.value) return "Ton journal est plein, préviens la personne qui gère l'app."
  return pending.value ? `Synchro en pause, ${pending.value}` : 'Synchro en pause'
})

async function retry(): Promise<void> {
  retrying.value = true
  try {
    await game.sync()
  } finally {
    retrying.value = false
  }
}
</script>

<template>
  <div role="status" aria-live="polite">
    <div v-if="offline || failing || full" class="offline" data-testid="offline-indicator">
      <BpIcon name="offline" :size="18" />
      <span>{{ text }}</span>
      <button v-if="failing" type="button" :disabled="retrying" @click="retry">Réessayer</button>
    </div>
  </div>
</template>

<style scoped>
/* Dans le flux, au-dessus de l'écran : il prend sa place, et ne recouvre donc ni la progression ni
   un bouton, quelle que soit la taille du texte. Il défile avec la page. */
.offline {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 2px 8px;
  padding: max(6px, env(safe-area-inset-top)) var(--gutter) 6px;
  background: var(--ink);
  color: var(--bg);
  font-size: var(--text-14);
  font-weight: 700;
}

.offline svg {
  flex: none;
}

.offline button {
  min-height: var(--tap);
  padding: 0 16px;
  border: 0;
  border-radius: var(--r-pill);
  background: var(--sun);
  color: var(--on-bright);
  font-weight: 800;
}
</style>
