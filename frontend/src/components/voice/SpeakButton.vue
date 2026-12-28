<script setup lang="ts">
// Bouton « Écouter » : lit `text` en anglais avec l'accent du profil (américain ou britannique),
// depuis le fichier audio généré s'il existe, sinon par la synthèse du navigateur.
// Sans `speed`, il suit le réglage « voix lente » du profil ; `speed="slow"` force la lecture
// lente (bouton « Lentement »). Hors ligne, un audio absent de l'appareil donne un message.
// Un second appui pendant la lecture l'arrête.
// Formes : `tile` (case de 72 px des actions d'une carte), `pill` (« Réécouter » sous une bulle),
// `icon` (rond de 44 px, le libellé n'est lu que par un lecteur d'écran).
import { computed, onBeforeUnmount, ref } from 'vue'

import BpIcon from '@/components/ui/BpIcon.vue'
import { toast } from '@/components/ui/toasts'
import { canSpeak } from '@/services/voice/state'
import { speak, stopSpeaking, type SpeechSpeed } from '@/services/voice/tts'
import { useProfileStore } from '@/stores/profile'

import { useAudioNotice } from './useAudioNotice'
import { useVoiceState } from './useVoiceState'

const props = withDefaults(
  defineProps<{
    /** Texte anglais à lire. */
    text: string
    speed?: SpeechSpeed
    variant?: 'tile' | 'pill' | 'icon'
    /** Libellé, visible sauf en `icon` ; par défaut « Écouter » ou « Lentement ». */
    label?: string
  }>(),
  { speed: undefined, variant: 'tile', label: undefined },
)

const emit = defineEmits<{ played: [] }>()

const profile = useProfileStore()
const voice = useVoiceState()
const notice = useAudioNotice()
const playing = ref(false)

const effectiveSpeed = computed<SpeechSpeed>(
  () => props.speed ?? (profile.profile?.slowSpeech ? 'slow' : 'normal'),
)
const text = computed(() => props.label ?? (props.speed === 'slow' ? 'Lentement' : 'Écouter'))
const icon = computed(() => (props.speed === 'slow' ? 'slow' : 'speaker'))
const available = computed(() => canSpeak(voice.value))

async function onClick(): Promise<void> {
  if (playing.value) {
    stopSpeaking()
    return
  }
  playing.value = true
  try {
    await speak(props.text, {
      accent: profile.profile?.voice ?? 'en-US',
      speed: effectiveSpeed.value,
    })
    emit('played')
  } catch (error) {
    if (notice.tell(error)) return
    toast(error instanceof Error ? error.message : 'La lecture a échoué.', { tone: 'bad' })
  } finally {
    playing.value = false
  }
}

onBeforeUnmount(() => {
  if (playing.value) stopSpeaking()
})
</script>

<template>
  <button
    type="button"
    class="speak"
    :class="[`speak--${variant}`, { 'speak--playing': playing }]"
    :disabled="!available"
    :aria-label="
      available
        ? variant === 'icon'
          ? text
          : undefined
        : `${text} : lecture indisponible sur ce navigateur`
    "
    @click="onClick"
  >
    <BpIcon :name="icon" :size="variant === 'tile' ? 26 : 18" />
    <span v-if="variant !== 'icon'">{{ text }}</span>
  </button>
</template>

<style scoped>
.speak {
  border: 2px solid var(--line);
  background: var(--surface);
  color: var(--ink);
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
}

.speak--tile {
  min-height: 72px;
  border-radius: var(--r-m);
  font-size: var(--text-15);
  flex-direction: column;
  gap: 4px;
}

.speak--tile svg {
  color: var(--lagoon);
}

.speak--pill {
  display: inline-flex;
  min-height: var(--tap);
  border: 0;
  border-radius: var(--r-pill);
  padding: 0 14px;
  font-size: var(--text-14);
  gap: 6px;
}

.speak--icon {
  width: var(--tap);
  height: var(--tap);
  border-radius: 50%;
}

.speak--icon svg {
  color: var(--lagoon);
}

.speak--playing {
  border-color: var(--lagoon);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--lagoon) 25%, transparent);
}

.speak--playing svg {
  animation: beat 0.8s var(--ease-out) infinite;
}

.speak:disabled {
  opacity: 0.55;
}

@keyframes beat {
  50% {
    transform: scale(1.15);
  }
}
</style>
