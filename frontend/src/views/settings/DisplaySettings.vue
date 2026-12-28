<script setup lang="ts">
// Réglages « Affichage et sons » : apparence (propre à l'appareil) et bruitages (dans le profil).
import { computed, ref, watch } from 'vue'

import { APPEARANCES } from '@/components/settings/options'
import { useProfileSettings } from '@/components/settings/useProfileSettings'
import ScreenHeader from '@/components/ui/ScreenHeader.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import SwitchToggle from '@/components/ui/SwitchToggle.vue'
import { getAppearance, setAppearance, type Appearance } from '@/design/appearance'

const { profile, bind } = useProfileSettings()

const appearance = ref<Appearance>(getAppearance())
watch(appearance, setAppearance)
const appearanceHint = computed(() =>
  appearance.value === 'auto'
    ? "L'app suit le mode clair ou sombre de ton appareil."
    : 'Ce choix ne vaut que pour cet appareil.',
)
const sounds = bind('soundsEnabled', true)
</script>

<template>
  <ScreenHeader
    title="Affichage et sons"
    :back="{ name: 'settings' }"
    back-label="Retour aux réglages"
  />
  <p v-if="!profile" class="body muted">Chargement du profil…</p>
  <div v-else class="body">
    <div class="setting">
      <p class="label">Apparence</p>
      <p class="hint">{{ appearanceHint }}</p>
      <SegmentedControl v-model="appearance" label="Apparence" :options="APPEARANCES" />
    </div>
    <SwitchToggle v-model="sounds" label="Sons du jeu" hint="Petits bruitages quand tu réussis." />
  </div>
</template>

<style scoped>
@import './settings.css';
</style>
