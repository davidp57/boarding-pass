<script setup lang="ts">
// Navigation basse : Accueil, Thèmes, Dico, Défi, Progrès. L'onglet courant passe en mandarine
// (teinte foncée en clair, pour tenir le contraste AA du libellé). Deux libellés sont raccourcis pour
// tenir à cinq ; un lecteur d'écran entend le nom entier, et le nombre de mots à revoir.
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import { plural } from '@/components/progress/labels'
import BpIcon from '@/components/ui/BpIcon.vue'
import type { IconName } from '@/components/ui/icons'
import { dueInJournal } from '@/core/dictionary'
import { useGameStore } from '@/stores/game'

interface Tab {
  name: string
  label: string
  icon: IconName
  /**
   * Suite du libellé raccourci, pour un lecteur d'écran seulement. Le libellé reste dans le nom : une
   * commande vocale (« touche Dico ») le trouve.
   */
  spoken?: string
  /** Pastille ; rien à zéro. */
  count?: number
}

const game = useGameStore()

/** Mots du dictionnaire à revoir, d'après le journal seul : la séance ne les propose pas. */
const due = computed(() => (game.state ? dueInJournal(game.state.words, game.state.today) : 0))

const tabs = computed<Tab[]>(() => [
  { name: 'home', label: 'Accueil', icon: 'home' },
  { name: 'themes', label: 'Thèmes', icon: 'globe' },
  {
    name: 'dictionary',
    label: 'Dico',
    icon: 'book',
    spoken: due.value ? ` : dictionnaire, ${plural(due.value, 'mot')} à revoir` : ' : dictionnaire',
    count: due.value,
  },
  { name: 'duo', label: 'Défi', icon: 'duo', spoken: ' à deux' },
  { name: 'progress', label: 'Progrès', icon: 'passport' },
])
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
      <span class="icon">
        <BpIcon :name="tab.icon" />
        <span v-if="tab.count" class="badge" aria-hidden="true">{{
          tab.count > 99 ? '99+' : tab.count
        }}</span>
      </span>
      <span
        >{{ tab.label }}<span v-if="tab.spoken" class="sr-only">{{ tab.spoken }}</span></span
      >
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
  grid-template-columns: repeat(5, minmax(0, 1fr));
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

.icon {
  position: relative;
  display: grid;
}

.badge {
  position: absolute;
  top: -5px;
  left: 50%;
  min-width: 1.5em;
  padding: 0 0.35em;
  border-radius: var(--r-pill);
  background: var(--tangerine);
  color: var(--on-bright);
  font-size: 0.8em;
  line-height: 1.5;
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
