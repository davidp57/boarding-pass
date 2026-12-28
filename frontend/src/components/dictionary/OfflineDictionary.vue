<script setup lang="ts">
// Audio du dictionnaire, à garder sur l'appareil : tous ses mots et toutes leurs phrases, pour la voix
// de l'apprenant.
import { computed } from 'vue'

import { AudioDownload, useVoiceState } from '@/components/voice'
import type { VocabularyWord } from '@/core/dictionary'
import { canStoreAudio, contentAudioUrls } from '@/services/voice/offline'
import { useProfileStore } from '@/stores/profile'

/** Les mots, une fois l'index audio du dictionnaire chargé. */
const props = defineProps<{ words: readonly VocabularyWord[] }>()

const profileStore = useProfileStore()
const voice = useVoiceState()

const urls = computed(() =>
  voice.value.audioFiles && canStoreAudio()
    ? contentAudioUrls(props.words, profileStore.profile?.voice ?? 'en-US')
    : [],
)
</script>

<template>
  <AudioDownload
    :urls="urls"
    pitch="Garde les voix du dictionnaire sur cet appareil, pour l’avion ou le métro. Reste sur cet écran pendant le téléchargement&nbsp;; interrompu, il reprend où il en était."
    done="Les mots et leurs phrases sont sur cet appareil&nbsp;: tu peux t’exercer sans réseau."
    purpose="pour écouter tout le dictionnaire sans réseau."
  />
</template>
