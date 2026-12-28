<script setup lang="ts">
// Audio d'un thème à bord, à garder sur l'appareil : au niveau joué par l'apprenant, pour sa voix et
// son indicatif.
import { computed } from 'vue'

import { AudioDownload, useVoiceState } from '@/components/voice'
import { getTheme } from '@/content/themes'
import { LEVEL_CODES } from '@/core/levels'
import { canStoreAudio, contentAudioUrls } from '@/services/voice/offline'
import { useProfileStore } from '@/stores/profile'

const props = defineProps<{ themeId: string }>()

const profileStore = useProfileStore()
const voice = useVoiceState()

const aboard = computed(() => profileStore.profile?.activeThemes.includes(props.themeId) ?? false)
const theme = computed(() => getTheme(props.themeId, profileStore.profile ?? {}))
const level = computed(() => (theme.value ? LEVEL_CODES[theme.value.level] : ''))
/** Fichiers du thème ; vide tant que le thème n'est pas chargé. */
const urls = computed(() =>
  aboard.value && voice.value.audioFiles && theme.value && canStoreAudio()
    ? contentAudioUrls(theme.value, profileStore.profile?.voice ?? 'en-US')
    : [],
)
</script>

<template>
  <AudioDownload
    :urls="urls"
    pitch="Garde les voix de ce thème sur cet appareil, pour l’avion ou le métro."
    :done="`Les voix du niveau ${level} sont sur cet appareil&nbsp;: tu peux jouer sans réseau.`"
    purpose="pour écouter ce thème sans réseau."
    :scope="`pour le niveau ${level}`"
  />
</template>
