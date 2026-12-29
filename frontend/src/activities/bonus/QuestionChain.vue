<script setup lang="ts">
// Chaîne question-réponse (BIZ-014). Un personnage pose une question, lue à voix haute ; l'apprenant
// répond librement au micro. Une réponse qui contient les mots-clés attendus (pas la phrase
// exacte) débloque la question suivante, et la chaîne raconte une petite histoire. Après un échec,
// ou avec « Je donne ma langue au chat », la réponse modèle sert d'aide ; après deux échecs,
// « Je l'ai dit » avance sans vérification.
// Fin : `chain_completed` (`selfAssessed` si une réponse est passée par « Je l'ai dit »).
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'

import { announce } from '@/components/ui/announcer'
import BpButton from '@/components/ui/BpButton.vue'
import BpIcon from '@/components/ui/BpIcon.vue'
import { MicButton, SpeakButton, useAudioNotice, usePronunciation } from '@/components/voice'
import {
  answerStep,
  confirmStep,
  currentStep,
  isChainFinished,
  startChain,
  type ChainState,
} from '@/core/bonus'
import type { MatchResult } from '@/core/match'
import { speak, stopSpeaking } from '@/services/voice/tts'
import { useProfileStore } from '@/stores/profile'
import type { Chain } from '@/types/generated/theme'
import type { Theme } from '@/core/levels'

import { AFTER_SUCCESS_MS } from '../constants'
import GiveUpButton from '../GiveUpButton.vue'
import { useActivity, type ActivityResult } from '../shared'
import { useFollowBottom } from '../useFollowBottom'

const props = defineProps<{
  theme: Theme
  /** Chaîne à jouer ; par défaut, la première du thème. */
  chain: Chain
}>()

const emit = defineEmits<{ progress: [current: number, total: number]; done: [ActivityResult] }>()

const { fr, record, cheer, finale } = useActivity()
const profile = useProfileStore()
const notice = useAudioNotice()
// Seuil de l'exigence de prononciation : un mot-clé écorché passe selon lui
const { threshold } = usePronunciation()

const total = props.chain.steps.length
const state = shallowRef<ChainState>(startChain(props.chain))
const step = computed(() => currentStep(props.chain, state.value))
/** Réponse acceptée de la question en cours, le temps de la montrer avant d'avancer. */
const accepted = ref(false)
let run = 0
let finished = false

/** Questions et réponses déjà échangées, dans l'ordre. */
const history = computed(() =>
  state.value.answers.map((answer) => {
    const asked = props.chain.steps.find((s) => s.id === answer.stepId)!
    return { id: answer.stepId, speaker: asked.speaker, en: asked.en, said: answer.said }
  }),
)

/** Question dont l'apprenant a demandé la réponse modèle. */
const helped = ref<string | null>(null)
const showSample = computed(() => state.value.failures > 0 || helped.value === step.value?.id)

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

const { follow: scrollDown } = useFollowBottom()

/** Lit la question en cours ; sans synthèse, le texte à l'écran suffit. */
async function ask(): Promise<void> {
  const current = step.value
  if (!current) return
  try {
    await speak(current.en, {
      accent: profile.profile?.voice ?? 'en-US',
      speed: profile.profile?.slowSpeech ? 'slow' : 'normal',
    })
  } catch (error) {
    notice.tellOnce(error)
    // Le bouton « Écouter » reste là, et le lecteur d'écran dit la question
    announce({ en: current.en })
  }
}

/** Juge la réponse libre : l'état de la chaîne avance (ou compte un échec) dans le même mouvement. */
function judge(alternatives: string[]): MatchResult {
  const { state: next, result } = answerStep(
    props.chain,
    state.value,
    alternatives,
    props.theme.slang,
    threshold.value,
  )
  if (!result.ok) state.value = next
  else pending = next
  return {
    ok: result.ok,
    score: result.matched.length / Math.max(1, result.matched.length + result.missing.length),
    missing: [],
  }
}
let pending: ChainState | null = null

async function advanceTo(next: ChainState): Promise<void> {
  accepted.value = true
  cheer()
  const mine = run
  await wait(AFTER_SUCCESS_MS)
  if (mine !== run) return
  state.value = next
  accepted.value = false
  pending = null
  if (isChainFinished(props.chain, next)) {
    await complete()
    return
  }
  emit('progress', next.index + 1, total)
  await scrollDown()
  void ask()
}

function giveUp(): void {
  const current = step.value
  if (!current) return
  helped.value = current.id
  announce(['Tu peux dire :', { en: current.reply.sample.en }, fr(current.reply.sample.fr)])
}

function onResult(result: MatchResult): void {
  if (!result.ok && step.value)
    announce([
      'Presque ! Tu peux dire :',
      { en: step.value.reply.sample.en },
      fr(step.value.reply.sample.fr),
    ])
  if (result.ok && pending && !accepted.value) void advanceTo(pending)
}

function onSaid(): void {
  if (!accepted.value) void advanceTo(confirmStep(props.chain, state.value))
}

async function complete(): Promise<void> {
  if (finished) return
  finished = true
  const selfAssessed = state.value.answers.some((a) => a.selfAssessed)
  await record('chain_completed', {
    themeId: props.theme.id,
    chainId: props.chain.id,
    ...(selfAssessed ? { selfAssessed } : {}),
  })
  finale()
  emit('done', { summary: `Chaîne « ${props.chain.title} » terminée` })
}

onMounted(() => {
  emit('progress', 1, total)
  void ask()
})

onBeforeUnmount(() => {
  run += 1
  stopSpeaking()
})
</script>

<template>
  <div class="chain">
    <p class="set">
      <BpIcon name="globe" :size="22" />
      <span
        ><b>{{ chain.title }}</b> · {{ chain.setting }}</span
      >
    </p>

    <ol class="thread">
      <template v-for="line in history" :key="line.id">
        <li class="bubble them">
          <small>{{ line.speaker }}</small>
          <p lang="en">{{ line.en }}</p>
        </li>
        <li class="bubble me done">
          <small>Toi</small>
          <p lang="en">{{ line.said }}</p>
        </li>
      </template>
      <li v-if="step" :key="step.id" class="bubble them now" :data-step="step.id">
        <small>{{ step.speaker }}</small>
        <p lang="en">{{ step.en }}</p>
        <em>{{ fr(step.fr) }}</em>
        <SpeakButton :text="step.en" variant="pill" label="Réécouter" />
      </li>
    </ol>

    <div v-if="step" class="reply thumb-foot thumb-foot--tall">
      <p v-if="showSample" class="sample">
        Tu peux dire : <b lang="en">{{ step.reply.sample.en }}</b>
        <small>{{ fr(step.reply.sample.fr) }}</small>
      </p>
      <template v-else>
        <p class="sample">Réponds avec tes mots : quelques mots justes suffisent.</p>
        <GiveUpButton v-if="!accepted" @click="giveUp" />
      </template>
      <MicButton
        :expected="`${chain.id}/${step.id}`"
        :judge="judge"
        idle-help="Garde le doigt sur le micro et réponds."
        success-help="Réponse comprise."
        @result="onResult"
        @said="onSaid"
      />
    </div>
    <BpButton v-else variant="ghost" disabled>Chaîne terminée</BpButton>
  </div>
</template>

<style scoped>
.chain {
  display: flex;
  flex-direction: column;
  gap: 12px;
  flex: 1;
}

.set {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--muted);
  font-size: var(--text-14);
}

.set :deep(svg) {
  flex: none;
  color: var(--lagoon);
}

.thread {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  flex: 1;
}

.bubble {
  border-radius: var(--r-m);
  padding: 12px 16px;
  max-width: 88%;
  animation: arrive var(--t-mid) var(--ease-out);
}

.bubble small {
  display: block;
  font-weight: 700;
  font-size: var(--text-13);
  margin-bottom: 2px;
}

.bubble p {
  font-size: var(--text-18);
  font-weight: 700;
  line-height: 1.35;
}

.bubble em {
  display: block;
  font-style: normal;
  color: var(--muted);
  font-size: var(--text-15);
  margin: 4px 0 8px;
}

.them {
  background: var(--sunk);
  border-bottom-left-radius: 4px;
}

.me {
  align-self: flex-end;
  background: var(--lagoon);
  color: var(--on-lagoon);
  border-bottom-right-radius: 4px;
}

.now {
  border: 2px solid var(--lagoon);
}

.reply {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  margin-top: auto;
}

.sample {
  text-align: center;
  color: var(--muted);
  font-size: var(--text-15);
}

.sample small {
  display: block;
}

@keyframes arrive {
  0% {
    transform: translateY(10px);
    opacity: 0;
  }
}
</style>
