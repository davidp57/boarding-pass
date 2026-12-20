<script setup lang="ts">
// Micro de 104 px : l'apprenant touche, dit `expected`, et le bouton passe par les états
// écoute → analyse → réussi ou à refaire. Le repli « Je l'ai dit » apparaît dès que
// `needsSelfAssessment()` le demande : API absente, micro refusé ou absent, réseau absent,
// ou deux échecs d'affilée sur la phrase.
// Événements : `result` (MatchResult, réussi ou non) et `said` (« Je l'ai dit », sans vérification).
// Avec `scorer`, le bouton juge par ce juge (mots-clés, roue de choix) au lieu de comparer à
// `expected`, et émet `scored` à la place de `result` ; `expected` reste la phrase de référence.
// Le composant n'attribue aucune XP : c'est à l'activité d'enregistrer l'événement voulu.
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import BpIcon from '@/components/ui/BpIcon.vue'
import { useSounds } from '@/components/ui/sounds'
import type { MatchResult } from '@/core/match'
import {
  ASR_MESSAGES,
  AsrError,
  listenAndMatch,
  listenAndScore,
  stopListening,
  type Scorer,
} from '@/services/voice/asr'
import { needsSelfAssessment, resetFailures } from '@/services/voice/state'

import { useVoiceState } from './useVoiceState'

export type MicStatus = 'idle' | 'listen' | 'analyse' | 'ok' | 'retry' | 'error'

/** Résultat d'un juge passé en `scorer` : `missing` alimente l'aide « Il manquait… ». */
export interface ScoredResult {
  ok: boolean
  missing?: string[]
}

const props = withDefaults(
  defineProps<{
    /** Phrase anglaise attendue. */
    expected: string
    /** Aide affichée avant l'écoute. */
    idleHelp?: string
    /** Texte affiché sous « Parfait ! » ; par défaut, la phrase reconnue. */
    successHelp?: string
    /** Juge propre à l'activité ; absent, le bouton compare à `expected`. */
    scorer?: Scorer<ScoredResult>
  }>(),
  {
    idleHelp: 'Touche le micro, puis lis la phrase à voix haute, tranquillement.',
    successHelp: undefined,
    scorer: undefined,
  },
)

const emit = defineEmits<{
  result: [result: MatchResult]
  scored: [result: ScoredResult]
  said: []
}>()

const voice = useVoiceState()
const sounds = useSounds()
const status = ref<MicStatus>('idle')
const interim = ref('')
const missing = ref<string[]>([])
const errorMessage = ref<string | null>(null)

const showSaid = computed(() => needsSelfAssessment(voice.value))
const asrAvailable = computed(() => voice.value.asrAvailable)
const busy = computed(() => status.value === 'listen' || status.value === 'analyse')

const title = computed(() => {
  switch (status.value) {
    case 'listen':
      return "Je t'écoute…"
    case 'analyse':
      return 'Je vérifie…'
    case 'ok':
      return 'Parfait !'
    case 'retry':
      return 'Presque !'
    case 'error':
      return 'On réessaie ?'
    default:
      return asrAvailable.value ? 'À toi !' : 'Dis-le à voix haute'
  }
})

const help = computed(() => {
  switch (status.value) {
    case 'listen':
      return interim.value ? `« ${interim.value} »` : 'Lis la phrase à voix haute, tranquillement.'
    case 'analyse':
      return interim.value ? `« ${interim.value} »` : 'Un instant.'
    case 'ok':
      return props.successHelp ?? 'Bien dit.'
    case 'retry':
      return missing.value.length > 0
        ? `Il manquait « ${missing.value.join(' ')} ». Réessaie.`
        : (props.scorer?.retryMessage ?? 'Réessaie, un peu plus lentement.')
    case 'error':
      return errorMessage.value ?? ASR_MESSAGES.other
    default:
      return asrAvailable.value ? props.idleHelp : ASR_MESSAGES.unavailable
  }
})

const micLabel = computed(() => (busy.value ? "Arrêter l'écoute" : 'Parler dans le micro'))

let attempt = 0

async function onMic(): Promise<void> {
  if (busy.value) {
    stopListening()
    return
  }
  const mine = ++attempt
  status.value = 'listen'
  interim.value = ''
  missing.value = []
  errorMessage.value = null
  try {
    const options = {
      onInterim: (text: string) => {
        if (mine === attempt) interim.value = text
      },
      onSpeechEnd: () => {
        if (mine === attempt) status.value = 'analyse'
      },
    }
    const scorer = props.scorer
    const result = scorer
      ? await listenAndScore(scorer, options)
      : await listenAndMatch(props.expected, options)
    if (mine !== attempt) return
    missing.value = result.missing ?? []
    status.value = result.ok ? 'ok' : 'retry'
    sounds.play(result.ok ? 'ok' : 'retry')
    if (scorer) emit('scored', result)
    else emit('result', result as MatchResult)
  } catch (error) {
    if (mine !== attempt) return
    if (error instanceof AsrError && error.code === 'aborted') {
      status.value = 'idle'
      return
    }
    errorMessage.value = error instanceof Error ? error.message : ASR_MESSAGES.other
    status.value = 'error'
  }
}

function onSaid(): void {
  if (busy.value) stopListening()
  emit('said')
}

/** Revient à l'état de départ ; `forgetFailures` remet aussi à zéro les échecs de la phrase. */
function reset(forgetFailures = false): void {
  attempt += 1
  if (busy.value) stopListening()
  status.value = 'idle'
  interim.value = ''
  missing.value = []
  errorMessage.value = null
  if (forgetFailures) resetFailures()
}

// Nouvelle phrase : on repart de l'état de départ et de zéro échec, sinon « Je l'ai dit »
// resterait affiché d'emblée après deux échecs sur la phrase précédente
watch(
  () => props.expected,
  () => reset(true),
)

onBeforeUnmount(() => {
  attempt += 1
  if (busy.value) stopListening()
})

defineExpose({ reset, status })
</script>

<template>
  <div class="mic-zone" :data-mic="status">
    <button
      type="button"
      class="mic"
      :aria-label="micLabel"
      :aria-pressed="busy"
      :disabled="!asrAvailable"
      @click="onMic"
    >
      <BpIcon v-if="status === 'ok'" name="check" :size="48" />
      <BpIcon v-else-if="status === 'retry'" name="retry" :size="44" />
      <BpIcon v-else name="mic" :size="44" />
    </button>
    <div aria-live="polite" class="mic-text">
      <p class="mic-state">{{ title }}</p>
      <p class="mic-help">{{ help }}</p>
    </div>
    <button v-if="showSaid" type="button" class="said" @click="onSaid">Je l'ai dit</button>
  </div>
</template>

<style scoped>
.mic-zone {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding-top: 8px;
}

.mic {
  position: relative;
  width: 104px;
  height: 104px;
  border-radius: 50%;
  border: 0;
  display: grid;
  place-items: center;
  background: var(--tangerine);
  color: var(--on-bright);
  box-shadow: var(--shadow-press);
  transition:
    transform var(--t-fast) var(--ease-out),
    box-shadow var(--t-fast),
    background var(--t-fast);
}

.mic:active:not(:disabled) {
  transform: translateY(4px);
  box-shadow: 0 1px 0 var(--tangerine-deep);
}

.mic:disabled {
  background: var(--sunk);
  color: var(--muted);
  box-shadow: none;
}

.mic::before {
  content: '';
  position: absolute;
  inset: -10px;
  border-radius: 50%;
  border: 4px solid var(--tangerine);
  opacity: 0;
}

[data-mic='listen'] .mic::before {
  animation: pulse 1.4s var(--ease-out) infinite;
}

[data-mic='analyse'] .mic::before {
  opacity: 1;
  border-style: dashed;
  animation: spin 1.6s linear infinite;
}

[data-mic='ok'] .mic {
  background: var(--ok);
  color: var(--on-state);
  box-shadow: 0 5px 0 var(--ok-deep);
}

[data-mic='retry'] .mic {
  background: var(--bad);
  color: var(--on-state);
  box-shadow: 0 5px 0 var(--bad-deep);
}

[data-mic='ok'] .mic svg {
  animation: pop var(--t-mid) var(--ease-bounce);
}

.mic-text {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  text-align: center;
}

.mic-state {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: 26px;
  line-height: 1.1;
}

.mic-help {
  color: var(--muted);
  font-size: 15px;
  max-width: 32ch;
}

.said {
  border: 0;
  background: none;
  min-height: var(--tap);
  padding: 0 12px;
  font-weight: 700;
  color: var(--lagoon);
  text-decoration: underline;
  text-underline-offset: 4px;
}

@keyframes pulse {
  0% {
    transform: scale(0.9);
    opacity: 0.8;
  }
  100% {
    transform: scale(1.25);
    opacity: 0;
  }
}

@keyframes spin {
  to {
    transform: rotate(1turn);
  }
}

@keyframes pop {
  0% {
    transform: scale(0.4);
  }
}
</style>
