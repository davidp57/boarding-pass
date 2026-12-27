<script setup lang="ts">
// Défi à deux : on choisit un thème actif, puis le partenaire tient le téléphone et pose les
// questions (voir ChallengeView).
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import BpButton from '@/components/ui/BpButton.vue'
import IconButton from '@/components/ui/IconButton.vue'
import ScreenHeader from '@/components/ui/ScreenHeader.vue'
import { getSummary } from '@/content/themes'
import { playLevel } from '@/core/levels'
import { useProfileStore } from '@/stores/profile'

const profile = useProfileStore()

const activeThemes = computed(() =>
  (profile.profile?.activeThemes ?? []).flatMap((id) => {
    const theme = getSummary(id)
    const level = theme && playLevel(theme, profile.profile ?? {})
    const questions = (level && theme.levels[level]?.questions) || 0
    return theme && questions > 0 ? [{ ...theme, questions }] : []
  }),
)
</script>

<template>
  <ScreenHeader title="Défi à deux">
    <template #actions>
      <IconButton icon="gear" label="Réglages" :to="{ name: 'settings' }" />
    </template>
  </ScreenHeader>
  <div class="body">
    <p class="intro">
      Quelqu'un te pose des questions en anglais, à voix haute. Il tient le téléphone et valide tes
      réponses.
    </p>
    <ul v-if="activeThemes.length" class="themes">
      <li v-for="theme in activeThemes" :key="theme.id">
        <RouterLink
          class="theme"
          :to="{ name: 'challenge', params: { themeId: theme.id } }"
          :data-theme="theme.id"
        >
          <span class="emoji" aria-hidden="true">{{ theme.emoji }}</span>
          <span class="label">
            <strong>{{ theme.title }}</strong>
            <small>{{ theme.questions }} questions</small>
          </span>
        </RouterLink>
      </li>
    </ul>
    <div v-else class="empty">
      <p>Aucun thème actif pour l'instant : choisis-en un pour jouer.</p>
      <BpButton :to="{ name: 'themes' }">Voir les thèmes</BpButton>
    </div>
  </div>
</template>

<style scoped>
.body {
  padding: 4px var(--gutter) var(--gutter);
  display: grid;
  gap: var(--gap);
}

.intro {
  color: var(--muted);
}

.themes {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  gap: var(--gap-s);
}

.theme {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: var(--tap-main);
  padding: 12px 16px;
  border-radius: var(--r-m);
  background: var(--surface);
  box-shadow: var(--shadow-ticket);
  color: var(--ink);
  text-decoration: none;
}

.emoji {
  flex: none;
  font-size: var(--text-30);
}

.label {
  display: grid;
}

.label small {
  color: var(--muted);
}

.empty {
  display: grid;
  gap: var(--gap-s);
}
</style>
