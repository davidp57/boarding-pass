<script setup lang="ts">
// Page d'entrée des réglages : une ligne par sous-page (`views/settings/`), avec la valeur courante.
import { computed } from 'vue'

import { plural } from '@/components/progress/labels'
import SettingsRow from '@/components/settings/SettingsRow.vue'
import { APPEARANCES, choiceName, LEVELS, VOICES } from '@/components/settings/options'
import IconButton from '@/components/ui/IconButton.vue'
import ScreenHeader from '@/components/ui/ScreenHeader.vue'
import { getAppearance } from '@/design/appearance'
import { updateAvailable } from '@/services/pwa/register'
import { useAuthStore } from '@/stores/auth'
import { useProfileStore } from '@/stores/profile'

const auth = useAuthStore()
const store = useProfileStore()

const rows = computed(() => {
  const profile = store.profile
  if (!profile) return []
  const rewards = profile.rewards.length
  return [
    {
      title: 'Toi',
      value: `Niveau ${choiceName(LEVELS, profile.level)}`,
      to: { name: 'settings-me' },
    },
    {
      title: 'Voix et micro',
      value: `Voix ${choiceName(VOICES, profile.voice)}`,
      to: { name: 'settings-voice' },
    },
    {
      title: 'Affichage et sons',
      value: `Apparence ${choiceName(APPEARANCES, getAppearance())}, sons du jeu ${
        profile.soundsEnabled ? 'activés' : 'coupés'
      }`,
      to: { name: 'settings-display' },
    },
    {
      title: 'Récompenses réelles',
      value: rewards ? plural(rewards, 'récompense') : "Aucune pour l'instant",
      to: { name: 'settings-rewards' },
    },
    {
      title: "Mon compte et l'app",
      value: updateAvailable.value
        ? 'Une nouvelle version est prête'
        : (auth.account?.username ?? ''),
      to: { name: 'settings-account' },
    },
  ]
})
const aboard = computed(() => plural(store.profile?.activeThemes.length ?? 0, 'thème'))
</script>

<template>
  <ScreenHeader title="Réglages" :back="{ name: 'home' }" back-label="Retour à l'accueil">
    <template v-if="auth.isAdmin" #actions>
      <IconButton icon="duo" label="Gérer les comptes" :to="{ name: 'admin' }" />
    </template>
  </ScreenHeader>

  <p v-if="!store.profile" class="body muted">Chargement du profil…</p>
  <nav v-else class="body" aria-label="Réglages">
    <SettingsRow v-for="row in rows" :key="row.title" v-bind="row" />
    <p class="themes">
      {{ aboard }} à bord. On met un thème à bord, ou on le retire, dans l'onglet
      <RouterLink :to="{ name: 'themes' }">Thèmes</RouterLink>.
    </p>
  </nav>
</template>

<style scoped>
@import './settings/settings.css';

.body {
  gap: 10px;
}

.themes {
  padding: 8px 14px;
  color: var(--muted);
  font-size: 15px;
}

.themes a {
  display: inline-block;
  padding-block: 10px;
}
</style>
