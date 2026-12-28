<script setup lang="ts">
// Micro d'un mot à dire dans sa phrase d'exemple (`utterance`, `core/sentence.ts`) : la phrase est
// refusée si le mot appris n'y est pas, et redemandée s'il est dit seul. Les boutons « La phrase »
// et « Lentement » la font écouter.
import { computed, ref } from 'vue'

import { MicButton, SpeakButton } from '@/components/voice'
import type { MatchResult } from '@/core/match'
import { utterance, type DeckWord } from '@/core/sentence'

const props = withDefaults(
  defineProps<{
    word: DeckWord
    /** Aide affichée avant l'écoute. */
    idleHelp?: string
    /** Libellé du bouton suivant ; présent, il prend la place du micro. */
    next?: string
  }>(),
  { idleHelp: 'Garde le doigt sur le micro et dis toute la phrase.', next: undefined },
)

const emit = defineEmits<{ result: [result: MatchResult]; said: []; next: [] }>()
/** Mots manquants à marquer dans la phrase affichée (voir `MicButton`). */
const missing = defineModel<readonly number[]>('missing', { default: () => [] })

const saying = computed(() => utterance(props.word))
const mic = ref<InstanceType<typeof MicButton> | null>(null)

defineExpose({ reset: (forgetFailures?: boolean) => mic.value?.reset(forgetFailures) })
</script>

<template>
  <MicButton
    ref="mic"
    v-model:missing="missing"
    :expected="saying.text"
    :required="saying.required"
    :idle-help="idleHelp"
    :next="next"
    @result="(result) => emit('result', result)"
    @said="emit('said')"
    @next="emit('next')"
  >
    <template #listen>
      <SpeakButton :text="saying.text" label="La phrase" variant="pill" />
      <SpeakButton :text="saying.text" speed="slow" variant="pill" />
    </template>
  </MicButton>
</template>

<style scoped>
:deep(.speak) {
  background: var(--sunk);
}
</style>
