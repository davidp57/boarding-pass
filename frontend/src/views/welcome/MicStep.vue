<script setup lang="ts">
// Étape « Ton micro » du parcours d'accueil : la demande d'autorisation part d'un bouton, puis on
// dit une phrase avec le micro des exercices (`MicButton`). Refusé, absent ou inconnu du
// navigateur, l'étape explique « Je l'ai dit ». Rien n'est inscrit au journal : c'est un essai.
import { onBeforeUnmount, ref, watch } from 'vue'

import MarkedText from '@/activities/MarkedText.vue'
import { announce, BpButton, BpCard } from '@/components/ui'
import { MicButton, provideAudioHome, SpeakButton, useVoiceState } from '@/components/voice'
import { ASR_MESSAGES, usesServerRecognition } from '@/services/voice/asr'
import { cancelRecording, lastStartError, startRecording } from '@/services/voice/recorder'
import { recordMicUnavailable, recordPermissionDenied } from '@/services/voice/state'
import { voiceDestination } from '@/services/voice/privacy'
import { activeStrategy } from '@/services/voice/strategy'

/** Phrase de l'essai : elle a déjà son fichier audio. */
const PHRASE = 'Nice to meet you!'

type Phase = 'ask' | 'try' | 'denied' | 'missing' | 'unsupported'

const voice = useVoiceState()
provideAudioHome('nowhere')

function firstPhase(): Phase {
  if (activeStrategy() === 'none') return 'unsupported'
  return voice.value.permissionDenied ? 'denied' : 'ask'
}
const phase = ref<Phase>(firstPhase())
const asking = ref(false)
const missing = ref<readonly number[]>([])
/** Essai validé par « Je l'ai dit » : le micro, lui, ne dit rien de plus. */
const said = ref(false)

function onSaid(): void {
  said.value = true
  announce("C'est noté. Tu peux embarquer.")
}

/** Ouvre le micro comme le ferait un exercice, juste le temps que le navigateur demande l'accord. */
async function ask(): Promise<void> {
  asking.value = true
  try {
    await startRecording(undefined, undefined, usesServerRecognition())
    await cancelRecording()
    const error = lastStartError()
    if (error === 'not-allowed') {
      recordPermissionDenied(ASR_MESSAGES['not-allowed'])
      phase.value = 'denied'
    } else if (error === 'audio-capture') {
      recordMicUnavailable(ASR_MESSAGES['audio-capture'])
      phase.value = 'missing'
    } else {
      phase.value = 'try'
    }
  } finally {
    asking.value = false
  }
}

// L'accord peut aussi être refusé pendant l'essai (reconnaissance du navigateur)
watch(
  () => voice.value.permissionDenied,
  (denied) => {
    if (denied) phase.value = 'denied'
  },
)

onBeforeUnmount(() => void cancelRecording())
</script>

<template>
  <template v-if="phase === 'ask'">
    <p>Ton navigateur va te demander l'accès au micro. Accepte, puis on fait un essai.</p>
    <p class="where">{{ voiceDestination() }}</p>
    <BpButton variant="sun" :loading="asking" @click="ask">Autoriser le micro</BpButton>
  </template>

  <template v-else-if="phase === 'try'">
    <BpCard tone="sunk" class="phrase">
      <p class="en" lang="en"><MarkedText :parts="[{ text: PHRASE }]" :missing="missing" /></p>
      <p class="fr">C'est un plaisir de te rencontrer&nbsp;!</p>
    </BpCard>
    <MicButton
      v-model:missing="missing"
      :expected="PHRASE"
      success-help="Ton micro marche. Tu peux embarquer."
      @said="onSaid"
    >
      <template #listen><SpeakButton :text="PHRASE" variant="pill" label="Écouter" /></template>
    </MicButton>
    <p v-if="said" class="noted">C'est noté. Tu peux embarquer.</p>
  </template>

  <BpCard v-else tone="sunk" class="without" role="status">
    <p v-if="phase === 'denied'"><strong>Le micro est refusé.</strong></p>
    <p v-else-if="phase === 'missing'"><strong>Je ne trouve pas de micro libre.</strong></p>
    <p v-else><strong>Ce navigateur ne sait pas écouter.</strong></p>
    <p>
      Tu peux jouer quand même : dis chaque phrase à voix haute, puis touche «&nbsp;Je l'ai
      dit&nbsp;».
    </p>
    <p v-if="phase === 'denied'">
      Tu pourras changer d'avis plus tard, dans les réglages de ton navigateur.
    </p>
    <BpButton v-if="phase === 'missing'" variant="ghost" block :loading="asking" @click="ask">
      Réessayer
    </BpButton>
  </BpCard>
</template>

<style scoped>
.where {
  color: var(--muted);
  font-size: var(--text-14);
}

.phrase {
  text-align: center;
}

.en {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-32);
  line-height: 1.1;
}

.fr {
  color: var(--muted);
}

.noted {
  text-align: center;
  font-weight: 700;
}

.without {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
</style>
