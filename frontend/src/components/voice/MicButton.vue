<script setup lang="ts">
// Micro de 104 px : l'apprenant touche, dit `expected`, et le bouton passe par les états
// écoute → analyse → réussi ou à refaire. Le repli « Je l'ai dit » apparaît dès que
// `needsSelfAssessment()` le demande : API absente, micro refusé ou absent, réseau absent,
// enregistrement qui gêne la reconnaissance, ou deux échecs d'affilée sur la phrase.
// Pendant l'écoute, la voix est aussi enregistrée (en mémoire) : après la tentative, « Moi » la
// rejoue et « Modèle » lit la phrase, pour comparer. Quand la reconnaissance passe par le serveur,
// c'est l'écoute elle-même qui enregistre (un seul micro ouvert) : un appui sur le micro arrête
// la capture et envoie la phrase, et l'écran passe de « Je t'écoute… » à « J'analyse… ».
// Avec `next`, le micro glisse sur le côté et rétrécit, et le bouton suivant prend sa place :
// le bouton principal reste au même endroit, sous le pouce (l'activité colle le bloc du micro en
// bas de l'écran avec `.thumb-foot`).
// Événements : `result` (MatchResult, réussi ou non), `said` (« Je l'ai dit », sans
// vérification) et `next`. Le composant n'attribue aucune XP : l'activité enregistre l'événement.
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import BpIcon from '@/components/ui/BpIcon.vue'
import { useSounds } from '@/components/ui/sounds'
import { toast } from '@/components/ui/toasts'
import { matchUtterance, type MatchResult } from '@/core/match'
import {
  ASR_MESSAGES,
  AsrError,
  finishListening,
  listenAndScore,
  stopListening,
  usesServerRecognition,
} from '@/services/voice/asr'
import { playAudio, stopAudio } from '@/services/voice/audio'
import {
  cancelRecording,
  isRecordingAvailable,
  lastRecording,
  startRecording,
  stopRecording,
} from '@/services/voice/recorder'
import {
  canSpeak,
  needsSelfAssessment,
  recordRecordingConflict,
  resetFailures,
} from '@/services/voice/state'
import { speak, stopSpeaking } from '@/services/voice/tts'
import { useProfileStore } from '@/stores/profile'

import { useVoiceState } from './useVoiceState'

export type MicStatus = 'idle' | 'listen' | 'analyse' | 'ok' | 'retry' | 'error' | 'recorded'

const props = withDefaults(
  defineProps<{
    /** Phrase anglaise attendue. */
    expected: string
    /** Aide affichée avant l'écoute. */
    idleHelp?: string
    /** Texte affiché sous « Parfait ! » ; par défaut, la phrase reconnue. */
    successHelp?: string
    /**
     * Juge autrement qu'en comparant à `expected` (réponse libre par mots-clés) ; `expected`
     * sert alors de clé pour compter les échecs du repli « Je l'ai dit ».
     */
    judge?: (alternatives: string[]) => MatchResult
    /** Montre le repli « Je l'ai dit » quand il est utile ; faux pour une mesure au micro seul. */
    allowSaid?: boolean
    /** Libellé du bouton suivant ; présent, il prend la place du micro. */
    next?: string
    /**
     * Phrase lue par « Modèle » ; par défaut `expected`, sauf avec `judge` (pas de modèle).
     * Une chaîne vide masque le bouton.
     */
    model?: string
    /** Enregistre la voix pendant l'écoute, pour « Moi » ; vrai par défaut. */
    record?: boolean
  }>(),
  {
    idleHelp: 'Touche le micro, puis lis la phrase à voix haute, tranquillement.',
    successHelp: undefined,
    judge: undefined,
    allowSaid: true,
    next: undefined,
    model: undefined,
    record: true,
  },
)

const emit = defineEmits<{ result: [result: MatchResult]; said: []; next: [] }>()

const voice = useVoiceState()
const sounds = useSounds()
const profile = useProfileStore()
const status = ref<MicStatus>('idle')
const interim = ref('')
const missing = ref<string[]>([])
const errorMessage = ref<string | null>(null)
/** URL `blob:` de la dernière tentative, pour « Moi ». */
const mine = ref<string | null>(null)
const comparing = ref<'me' | 'model' | null>(null)
/** La tentative en cours passe par le serveur (relevé à chaque appui). */
const viaServer = ref(false)

const canRecord = computed(() => props.record && isRecordingAvailable())
const asrAvailable = computed(() => voice.value.asrAvailable)
// Sans reconnaissance (ou quand elle se bat avec l'enregistrement pour le micro), le micro
// ne fait plus qu'enregistrer : un appui pour commencer, un autre pour arrêter. Seulement si
// « Je l'ai dit » existe : c'est lui qui valide, une mesure au micro seul n'a pas d'autre issue
const recordOnly = computed(
  () =>
    props.allowSaid && canRecord.value && (!asrAvailable.value || voice.value.recordingConflict),
)
const micEnabled = computed(() => asrAvailable.value || recordOnly.value)
const showSaid = computed(() => props.allowSaid && needsSelfAssessment(voice.value))
const busy = computed(() => status.value === 'listen' || status.value === 'analyse')
const hasNext = computed(() => Boolean(props.next))
const modelText = computed(() => props.model ?? (props.judge ? '' : props.expected))
const showCompare = computed(() => mine.value !== null && !busy.value)

const title = computed(() => {
  switch (status.value) {
    case 'listen':
      return recordOnly.value ? "Je t'enregistre…" : "Je t'écoute…"
    case 'analyse':
      return viaServer.value ? "J'analyse…" : 'Je vérifie…'
    case 'ok':
      return 'Parfait !'
    case 'retry':
      return 'Presque !'
    case 'error':
      return 'On réessaie ?'
    case 'recorded':
      return 'Écoute-toi'
    default:
      return asrAvailable.value ? 'À toi !' : 'Dis-le à voix haute'
  }
})

const help = computed(() => {
  switch (status.value) {
    case 'listen':
      if (recordOnly.value) return 'Dis la phrase, puis touche le micro pour arrêter.'
      return interim.value ? `« ${interim.value} »` : 'Lis la phrase à voix haute, tranquillement.'
    case 'analyse':
      return interim.value ? `« ${interim.value} »` : 'Un instant.'
    case 'ok':
      return props.successHelp ?? 'Bien dit.'
    case 'retry':
      return missing.value.length > 0
        ? `Il manquait « ${missing.value.join(' ')} ». Réessaie.`
        : 'Réessaie, un peu plus lentement.'
    case 'error':
      return errorMessage.value ?? ASR_MESSAGES.other
    case 'recorded':
      return modelText.value
        ? "Compare avec le modèle, puis touche « Je l'ai dit »."
        : "Réécoute-toi, puis touche « Je l'ai dit »."
    default:
      if (recordOnly.value) return 'Touche le micro, dis la phrase, puis touche-le pour arrêter.'
      return asrAvailable.value ? props.idleHelp : ASR_MESSAGES.unavailable
  }
})

const micLabel = computed(() => {
  if (busy.value) return recordOnly.value ? "Arrêter l'enregistrement" : "Arrêter l'écoute"
  if (hasNext.value) return 'Redire la phrase'
  return 'Parler dans le micro'
})

let attempt = 0

/** Arrête « Moi » ou « Modèle » en cours. */
function stopComparing(): void {
  if (comparing.value) stopSpeaking()
  comparing.value = null
}

/** Nouvelle tentative : l'enregistrement précédent ne sert plus. */
function forgetMine(): void {
  stopComparing()
  mine.value = null
}

async function onMic(): Promise<void> {
  if (busy.value) {
    if (recordOnly.value) await finishRecording(attempt)
    else finishListening()
    return
  }
  const turn = ++attempt
  viaServer.value = !recordOnly.value && usesServerRecognition()
  forgetMine()
  // Une lecture (phrase modèle, « Moi ») qui joue encore se coupe avant d'ouvrir le micro
  stopSpeaking()
  interim.value = ''
  missing.value = []
  errorMessage.value = null
  status.value = 'listen'
  if (recordOnly.value) {
    // La garde de durée coupe le micro : l'écran passe à la réécoute au lieu de « Je t'enregistre »
    const autoStop = () => {
      if (turn === attempt && status.value === 'listen') void finishRecording(turn)
    }
    if (!(await startRecording(autoStop)) && turn === attempt) {
      errorMessage.value = "Je n'arrive pas à enregistrer ta voix. Touche « Je l'ai dit »."
      status.value = 'error'
    }
    return
  }
  // La reconnaissance part d'abord, dans le geste (contrainte iOS) ; l'enregistrement suit
  const listening = listenAndScore(
    {
      key: props.expected,
      score: (alternatives) =>
        props.judge ? props.judge(alternatives) : matchUtterance(props.expected, alternatives),
    },
    {
      onInterim: (text) => {
        if (turn === attempt) interim.value = text
      },
      onSpeechEnd: () => {
        if (turn === attempt) status.value = 'analyse'
      },
    },
  )
  // Par le serveur, l'écoute enregistre déjà : on ne rouvre pas le micro une seconde fois
  const recording = canRecord.value && !viaServer.value ? startRecording() : Promise.resolve(false)
  try {
    const result = await listening
    await keepRecording(turn)
    if (turn !== attempt) return
    missing.value = result.missing
    status.value = result.ok ? 'ok' : 'retry'
    sounds.play(result.ok ? 'ok' : 'retry')
    emit('result', result)
  } catch (error) {
    const recorded = await recording
    await keepRecording(turn)
    if (turn !== attempt) return
    if (error instanceof AsrError && error.code === 'aborted') {
      status.value = 'idle'
      return
    }
    // Le micro « absent » alors qu'on l'enregistrait : c'est l'enregistrement qui le prenait
    if (recorded && error instanceof AsrError && error.code === 'audio-capture') {
      recordRecordingConflict()
    }
    errorMessage.value = error instanceof Error ? error.message : ASR_MESSAGES.other
    status.value = 'error'
  }
}

/** Arrête l'enregistrement de la tentative `turn` et le garde pour « Moi ». */
async function keepRecording(turn: number): Promise<void> {
  if (!canRecord.value) return
  // La garde de durée, ou l'écoute par le serveur, a pu arrêter l'enregistrement avant
  const recording = (await stopRecording()) ?? lastRecording()
  if (turn === attempt) mine.value = recording?.url ?? null
}

async function finishRecording(turn: number): Promise<void> {
  // La garde de durée a pu arrêter l'enregistrement avant l'apprenant
  const recording = (await stopRecording()) ?? lastRecording()
  if (turn === attempt) mine.value = recording?.url ?? null
  if (turn === attempt) status.value = mine.value ? 'recorded' : 'idle'
}

async function playMine(): Promise<void> {
  if (!mine.value) return
  if (comparing.value === 'me') return stopComparing()
  stopComparing()
  comparing.value = 'me'
  try {
    await playAudio(mine.value)
  } catch {
    toast("Ton enregistrement n'a pas pu être lu.", { tone: 'bad' })
  } finally {
    if (comparing.value === 'me') comparing.value = null
  }
}

async function playModel(): Promise<void> {
  if (comparing.value === 'model') return stopComparing()
  stopComparing()
  comparing.value = 'model'
  try {
    await speak(modelText.value, { accent: profile.profile?.voice ?? 'en-US' })
  } catch (error) {
    toast(error instanceof Error ? error.message : 'La lecture a échoué.', { tone: 'bad' })
  } finally {
    if (comparing.value === 'model') comparing.value = null
  }
}

function onSaid(): void {
  if (busy.value) {
    if (recordOnly.value) void finishRecording(attempt)
    else stopListening()
  }
  emit('said')
}

function onNext(): void {
  stopComparing()
  emit('next')
}

/** Revient à l'état de départ ; `forgetFailures` remet aussi à zéro les échecs de la phrase. */
function reset(forgetFailures = false): void {
  attempt += 1
  if (busy.value) stopListening()
  void cancelRecording()
  forgetMine()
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
  void cancelRecording()
  if (comparing.value === 'me') stopAudio()
  else if (comparing.value) stopSpeaking()
})

defineExpose({ reset, status })
</script>

<template>
  <div class="mic-zone" :class="{ 'mic-zone--next': hasNext }" :data-mic="status">
    <div aria-live="polite" class="mic-text">
      <p class="mic-state">{{ title }}</p>
      <p class="mic-help">{{ help }}</p>
    </div>
    <div v-if="showCompare" class="compare" role="group" aria-label="Comparer">
      <button
        type="button"
        class="cmp"
        :class="{ 'cmp--on': comparing === 'me' }"
        @click="playMine"
      >
        <BpIcon name="mic" :size="18" />Moi
      </button>
      <button
        v-if="modelText"
        type="button"
        class="cmp"
        :class="{ 'cmp--on': comparing === 'model' }"
        :disabled="!canSpeak(voice)"
        @click="playModel"
      >
        <BpIcon name="speaker" :size="18" />Modèle
      </button>
    </div>
    <div class="dock">
      <button
        type="button"
        class="mic"
        :aria-label="micLabel"
        :aria-pressed="busy"
        :disabled="!micEnabled"
        @click="onMic"
      >
        <BpIcon v-if="status === 'ok'" name="check" :size="48" />
        <BpIcon v-else-if="status === 'retry'" name="retry" :size="44" />
        <BpIcon v-else name="mic" :size="44" />
      </button>
      <Transition name="swap">
        <button v-if="hasNext" type="button" class="next" @click="onNext">{{ next }}</button>
      </Transition>
      <button v-if="showSaid && !hasNext" type="button" class="said" @click="onSaid">
        Je l'ai dit
      </button>
    </div>
  </div>
</template>

<style scoped>
/*
 * L'activité pose le bloc qui contient le micro dans un pied `.thumb-foot` (base.css), collé en
 * bas de l'écran : `sticky` ne sort pas de son parent, c'est donc le bloc enfant direct de
 * l'activité qui colle, pas cette zone.
 */
.mic-zone {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  width: 100%;
}

.dock {
  position: relative;
  width: 100%;
  height: 104px;
}

.mic {
  position: absolute;
  top: 0;
  left: calc(50% - 52px);
  width: 104px;
  height: 104px;
  border-radius: 50%;
  border: 0;
  display: grid;
  place-items: center;
  background: var(--tangerine);
  color: var(--on-bright);
  box-shadow: var(--shadow-press);
  transform-origin: left center;
  transition:
    left var(--t-mid) var(--ease-out),
    scale var(--t-mid) var(--ease-out),
    translate var(--t-fast) var(--ease-out),
    box-shadow var(--t-fast),
    background var(--t-fast);
}

/* Le micro glisse à gauche et rétrécit : le bouton suivant prend sa place */
.mic-zone--next .mic {
  left: 0;
  scale: 0.6;
}

.mic:active:not(:disabled) {
  translate: 0 4px;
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

.next {
  position: absolute;
  top: 50%;
  left: 50%;
  translate: -50% -50%;
  width: min(220px, calc(100% - 140px));
  min-height: 72px;
  padding: 0 18px;
  border: 0;
  border-radius: var(--r-pill);
  background: var(--tangerine);
  color: var(--on-bright);
  box-shadow: var(--shadow-press);
  font-family: var(--f-display);
  font-size: 24px;
  font-weight: 800;
  letter-spacing: 0.02em;
  transition:
    translate var(--t-fast) var(--ease-out),
    box-shadow var(--t-fast);
}

.next:active {
  translate: -50% calc(-50% + 4px);
  box-shadow: 0 1px 0 var(--tangerine-deep);
}

/* Le bouton suivant naît du micro : il grossit depuis le centre, avec un léger rebond */
.swap-enter-active {
  transition:
    scale var(--t-mid) var(--ease-bounce),
    opacity var(--t-fast);
}

.swap-enter-from {
  scale: 0.5;
  opacity: 0;
}

.said {
  position: absolute;
  top: 50%;
  right: 0;
  translate: 0 -50%;
  border: 0;
  background: none;
  min-height: var(--tap);
  padding: 0 4px;
  font-weight: 700;
  color: var(--lagoon);
  text-decoration: underline;
  text-underline-offset: 4px;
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

.compare {
  display: flex;
  gap: 10px;
}

.cmp {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: var(--tap);
  min-width: 112px;
  justify-content: center;
  padding: 0 16px;
  border: 2px solid var(--line);
  border-radius: var(--r-pill);
  background: var(--surface);
  color: var(--ink);
  font-weight: 700;
}

.cmp svg {
  color: var(--lagoon);
}

.cmp--on {
  border-color: var(--lagoon);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--lagoon) 25%, transparent);
}

.cmp:disabled {
  opacity: 0.55;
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
