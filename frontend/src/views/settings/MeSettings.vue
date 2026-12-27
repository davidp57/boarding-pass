<script setup lang="ts">
// Réglages « Toi » : prénom, accord, niveau, exigence de prononciation, indicatif radio.
import { computed, ref, watch } from 'vue'

import { GENRES, LEVELS, PRONUNCIATIONS, STRICTNESS_NAMES } from '@/components/settings/options'
import { useProfileSettings } from '@/components/settings/useProfileSettings'
import ScreenHeader from '@/components/ui/ScreenHeader.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import TextField from '@/components/ui/TextField.vue'
import { usesCallsign } from '@/content/themes'
import { FLIGHTS, resolveFlight } from '@/core/callsign'
import { resolveStrictness } from '@/core/match'

const { profile, save, bind } = useProfileSettings()

const genre = bind('genre', 'neutre')
const level = bind('level', 'beginner')
const pronunciation = bind('pronunciation', 'auto')
const pronunciationHint = computed(() => {
  const name = STRICTNESS_NAMES[resolveStrictness(pronunciation.value, level.value)]
  return pronunciation.value === 'auto'
    ? `Selon ton niveau : ${name}. Un mot un peu écorché passe quand même, et je te le montre.`
    : `Exigence ${name}, quel que soit ton niveau.`
})

// L'indicatif ne sert qu'aux thèmes qui le disent : sans eux à bord, rien à régler
const showCallsign = computed(() => (profile.value?.activeThemes ?? []).some(usesCallsign))
// Pas `bind` : une patrouille retirée de la liste s'affiche sous celle qui la remplace
const callsign = computed<string>({
  get: () => resolveFlight(profile.value?.callsign).id,
  set: (value) => void save({ callsign: value }),
})
const callsignName = computed(() => resolveFlight(profile.value?.callsign).name)
const CALLSIGNS = FLIGHTS.map(({ id, name }) => ({ value: id, label: name }))

const displayName = ref('')
watch(
  () => profile.value?.displayName,
  (value) => (displayName.value = value ?? ''),
  { immediate: true },
)
function saveName(): void {
  const name = displayName.value.trim()
  if (profile.value && name !== profile.value.displayName) void save({ displayName: name })
}
</script>

<template>
  <ScreenHeader title="Toi" :back="{ name: 'settings' }" back-label="Retour aux réglages" />
  <p v-if="!profile" class="body muted">Chargement du profil…</p>
  <div v-else class="body">
    <TextField
      v-model="displayName"
      label="Ton prénom dans l'app"
      autocomplete="nickname"
      :maxlength="40"
      @focusout="saveName"
    />
    <div class="setting">
      <p class="label">Accord des titres</p>
      <p class="hint">Voyageuse, Voyageur ou Voyageur·se : à toi de choisir.</p>
      <SegmentedControl v-model="genre" label="Accord des titres" :options="GENRES" />
    </div>
    <div class="setting">
      <p class="label">Niveau d'anglais</p>
      <SegmentedControl v-model="level" label="Niveau d'anglais" :options="LEVELS" />
    </div>
    <div class="setting">
      <p class="label">Exigence de prononciation</p>
      <p class="hint">{{ pronunciationHint }}</p>
      <SegmentedControl
        v-model="pronunciation"
        label="Exigence de prononciation"
        :options="PRONUNCIATIONS"
      />
    </div>
    <div v-if="showCallsign" id="indicatif" class="setting">
      <p class="label">Ton indicatif à la radio</p>
      <p class="hint">
        Dans le thème Pilote de chasse, tu es <span lang="en">{{ callsignName }} one</span> et ton
        ailier <span lang="en">{{ callsignName }} two</span>.
      </p>
      <SegmentedControl v-model="callsign" label="Ton indicatif à la radio" :options="CALLSIGNS" />
    </div>
  </div>
</template>

<style scoped>
@import './settings.css';
</style>
