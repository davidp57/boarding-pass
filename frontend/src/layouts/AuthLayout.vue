<script setup lang="ts">
// Écrans sans session (connexion, inscription, réinitialisation) : en-tête mandarine au nom de
// l'app, puis le formulaire sur un billet qui le chevauche.
import { RouterView } from 'vue-router'

import BpIcon from '@/components/ui/BpIcon.vue'
</script>

<template>
  <div class="auth">
    <header class="hello">
      <BpIcon name="plane" :size="34" />
      <p class="brand">Boarding Pass</p>
      <p class="tagline">L'anglais à l'oral, dix minutes à la fois.</p>
    </header>
    <main class="ticket">
      <RouterView />
    </main>
  </div>
</template>

<style scoped>
.auth {
  max-width: var(--column);
  margin: 0 auto;
  min-height: 100svh;
  min-height: 100dvh;
  background: var(--bg);
  display: flex;
  flex-direction: column;
}

.hello {
  background: var(--tangerine);
  color: var(--on-bright);
  padding: 28px var(--gutter) 84px;
}

.hello svg {
  transform: rotate(45deg);
}

.brand {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-44);
  line-height: 1;
  margin-top: 8px;
}

.tagline {
  font-weight: 600;
  margin-top: 4px;
}

.ticket {
  margin: -56px 14px 24px;
  background: var(--surface);
  border-radius: var(--r-m);
  box-shadow: var(--shadow-ticket);
  padding: 18px 16px 22px;
}
</style>
