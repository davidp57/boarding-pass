<script setup lang="ts">
// Accueil : coquille. L'en-tête mandarine salue l'apprenant ; la carte d'embarquement, les
// missions et le lancement de séance viendront avec l'écran d'accueil.
import { computed } from 'vue'

import IconButton from '@/components/ui/IconButton.vue'
import { accorder } from '@/core/state'
import { useAuthStore } from '@/stores/auth'
import { useProfileStore } from '@/stores/profile'

const profile = useProfileStore()
const auth = useAuthStore()
const name = computed(() => profile.profile?.displayName || auth.account?.username || '')
const ready = computed(() =>
  accorder("{Prêt|Prête|Prêt·e} pour l'embarquement ?", profile.profile?.genre ?? 'neutre'),
)
</script>

<template>
  <header class="hello">
    <div>
      <h1>Hello{{ name ? `, ${name}` : '' }}</h1>
      <p>{{ ready }}</p>
    </div>
    <IconButton icon="gear" label="Réglages" :to="{ name: 'settings' }" class="on-bright" />
  </header>
  <div class="body">
    <p class="soon">Ta carte d'embarquement et tes missions du jour arrivent ici.</p>
  </div>
</template>

<style scoped>
.hello {
  background: var(--tangerine);
  color: var(--on-bright);
  padding: 18px var(--gutter) 28px;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.hello h1 {
  font-size: 40px;
  overflow-wrap: anywhere;
}

.hello p {
  margin-top: 2px;
  font-weight: 600;
}

.hello .on-bright {
  background: rgba(26, 18, 48, 0.12);
  color: var(--on-bright);
}

.body {
  padding: var(--gutter);
}

.soon {
  color: var(--muted);
}
</style>
