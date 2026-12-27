<script setup lang="ts">
// Navigation basse : Accueil, Thèmes, Défi à deux, Progrès. L'onglet courant passe en mandarine
// (teinte foncée en clair, pour tenir le contraste AA du libellé).
import { RouterLink } from 'vue-router'

import BpIcon from '@/components/ui/BpIcon.vue'
import type { IconName } from '@/components/ui/icons'

const tabs: { name: string; label: string; icon: IconName }[] = [
  { name: 'home', label: 'Accueil', icon: 'home' },
  { name: 'themes', label: 'Thèmes', icon: 'globe' },
  { name: 'duo', label: 'Défi à deux', icon: 'duo' },
  { name: 'progress', label: 'Progrès', icon: 'passport' },
]
</script>

<template>
  <nav class="tabs" aria-label="Navigation principale">
    <RouterLink
      v-for="tab in tabs"
      :key="tab.name"
      :to="{ name: tab.name }"
      class="tab"
      exact-active-class="tab--on"
    >
      <BpIcon :name="tab.icon" />
      <span>{{ tab.label }}</span>
    </RouterLink>
  </nav>
</template>

<style scoped>
.tabs {
  position: fixed;
  z-index: 20;
  bottom: 0;
  left: 50%;
  transform: translateX(-50%);
  width: min(var(--column), 100%);
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  border-top: 1px solid var(--line);
  background: var(--surface);
  padding-bottom: env(safe-area-inset-bottom);
}

.tab {
  min-height: var(--tabbar-h);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  font-size: var(--text-tab);
  font-weight: 700;
  color: var(--muted);
  text-decoration: none;
  text-align: center;
  line-height: 1.2;
}

.tab--on {
  color: var(--tangerine-ink);
}

.tab--on svg {
  animation: hop var(--t-mid) var(--ease-bounce);
}

@keyframes hop {
  40% {
    transform: translateY(-4px);
  }
}
</style>
