<script setup lang="ts">
// Réglages « Voix et micro » : la voix qui parle, et celle de l'apprenant (qui l'écoute, où elle part).
import { computed, ref, watch } from 'vue'

import { ASR_MODES, SPEEDS, VOICES } from '@/components/settings/options'
import { useProfileSettings } from '@/components/settings/useProfileSettings'
import BpButton from '@/components/ui/BpButton.vue'
import ScreenHeader from '@/components/ui/ScreenHeader.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import SpeakButton from '@/components/voice/SpeakButton.vue'
import { detectVoiceSupport } from '@/services/voice/asr'
import { voiceDestination } from '@/services/voice/privacy'
import { getAsrMode, setAsrMode, type AsrMode } from '@/services/voice/strategy'

const { profile, save, bind } = useProfileSettings()

const voice = bind('voice', 'en-US')
const speed = computed<'normal' | 'slow'>({
  get: () => (profile.value?.slowSpeech ? 'slow' : 'normal'),
  set: (value) => void save({ slowSpeech: value === 'slow' }),
})

// Reconnaissance de la voix : réglage de cet appareil, pas du profil (il dépend du navigateur)
const asrMode = ref<AsrMode>(getAsrMode())
watch(asrMode, (mode) => {
  setAsrMode(mode)
  detectVoiceSupport()
})
const destination = computed(() => voiceDestination(asrMode.value))
</script>

<template>
  <ScreenHeader
    title="Voix et micro"
    :back="{ name: 'settings' }"
    back-label="Retour aux réglages"
  />
  <p v-if="!profile" class="body muted">Chargement du profil…</p>
  <div v-else class="body">
    <div class="setting">
      <p class="label">Accent de la voix</p>
      <SegmentedControl v-model="voice" label="Accent de la voix" :options="VOICES" />
    </div>
    <div class="setting">
      <p class="label">Vitesse de lecture</p>
      <SegmentedControl v-model="speed" label="Vitesse de lecture" :options="SPEEDS" />
    </div>
    <SpeakButton text="Hello! Welcome aboard." variant="pill" label="Essayer la voix" class="try" />
    <div class="setting">
      <p class="label">Reconnaissance de la voix</p>
      <SegmentedControl v-model="asrMode" label="Reconnaissance de la voix" :options="ASR_MODES" />
      <p class="hint" role="status" data-testid="voice-destination">{{ destination }}</p>
    </div>
    <div class="setting">
      <p class="hint">Le micro ne marche pas&nbsp;? Cette page dit pourquoi.</p>
      <BpButton variant="ghost" block :to="{ name: 'diag-micro' }">Diagnostic du micro</BpButton>
    </div>
  </div>
</template>

<style scoped>
@import './settings.css';

.body .try {
  align-self: flex-start;
  background: var(--sunk);
}
</style>
