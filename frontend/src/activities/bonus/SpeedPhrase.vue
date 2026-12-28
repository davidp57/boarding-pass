<script setup lang="ts">
// Phrase la plus rapide (BIZ-011, BIZ-044). Une série de 5 phrases d'exemple du thème, où le mot
// appris est obligatoire : l'apprenant touche « Go », la phrase s'affiche et le chrono part ; il la
// dit au micro, et le temps s'arrête quand le micro la valide (un essai raté ne coupe pas le
// chrono). Un temps fait sur l'expression seule est un autre record. Le record de la phrase vient du
// journal ; un record battu déclenche une petite fête. Le temps inclut le geste sur le micro et
// l'analyse du navigateur : il compare une phrase à elle-même, pas à une règle absolue.
// Sans reconnaissance vocale, l'activité n'a pas de sens (pas d'auto-évaluation) : l'hôte la masque.
// Hors ligne, le chrono ne part pas : l'écran le dit, et propose de passer la phrase.
// Événements : `sprint_said` par phrase validée (temps crédible seulement), `sprint_completed`.
import { computed, onBeforeUnmount, ref } from 'vue'

import PronText from '@/components/themes/PronText.vue'
import { announce } from '@/components/ui/announcer'
import BpButton from '@/components/ui/BpButton.vue'
import { MicButton, useVoiceState } from '@/components/voice'
import { beatsRecord, drawSprint, sprintKey, sprintTime } from '@/core/bonus'
import type { MatchResult } from '@/core/match'
import { utterance } from '@/core/sentence'
import { useGameStore } from '@/stores/game'
import type { Theme } from '@/core/levels'

import SentenceText from '../SentenceText.vue'
import { pronLevel, useActivity, type ActivityResult } from '../shared'
import { freshSeed } from '../text'
import { CHRONO_TICK_MS, formatSeconds } from './constants'

const props = defineProps<{
  theme: Theme
  /** Graine du tirage (tests) ; par défaut, un tirage neuf. */
  seed?: string
}>()

const emit = defineEmits<{ progress: [current: number, total: number]; done: [ActivityResult] }>()

const { record, cheer, finale, sounds } = useActivity()
const game = useGameStore()
const voice = useVoiceState()

const words = drawSprint(props.theme, props.seed ?? freshSeed()).flatMap((id) => {
  const word = props.theme.words.find((w) => w.id === id)
  return word ? [word] : []
})
const total = words.length

type Phase = 'ready' | 'running' | 'done'
const index = ref(0)
const phase = ref<Phase>('ready')
const elapsed = ref(0)
const missing = ref<readonly number[]>([])
const word = computed(() => words[index.value]!)
const saying = computed(() => utterance(word.value))
/** L'écran dit la phrase d'exemple, pas l'expression seule : le record n'est pas le même. */
const sentence = computed(() => saying.value.parts !== undefined)
/** Résultat de la phrase qui vient d'être dite. */
const outcome = ref<{ ms: number | null; kind: 'record' | 'first' | 'slower' | 'invalid' } | null>(
  null,
)
const validated = ref(0)
const records = ref(0)

/** Record de la phrase en cours, relevé avant son départ : le nouveau temps ne le masque pas. */
let before: number | undefined
let startedAt = 0
let timer: ReturnType<typeof setInterval> | undefined
let finished = false

const personalBest = computed(
  () =>
    game.state?.bonus.sprintRecords[sprintKey(props.theme.id, word.value.id, sentence.value)]?.ms,
)
const last = computed(() => index.value === total - 1)

function stopTimer(): void {
  clearInterval(timer)
  timer = undefined
}

function go(): void {
  before = personalBest.value
  startedAt = Date.now()
  elapsed.value = 0
  outcome.value = null
  phase.value = 'running'
  timer = setInterval(() => (elapsed.value = Date.now() - startedAt), CHRONO_TICK_MS)
}

async function onResult(result: MatchResult): Promise<void> {
  if (phase.value !== 'running' || !result.ok) return
  stopTimer()
  const ms = sprintTime(startedAt, Date.now())
  phase.value = 'done'
  if (ms === null) {
    elapsed.value = Date.now() - startedAt
    outcome.value = { ms, kind: 'invalid' }
    announce('Temps non compté : trop long ou trop court.')
    return
  }
  elapsed.value = ms
  validated.value += 1
  const beaten = beatsRecord(before, ms)
  const kind = beaten ? 'record' : before === undefined ? 'first' : 'slower'
  outcome.value = { ms, kind }
  announce(
    kind === 'record'
      ? `Nouveau record ! ${formatSeconds(ms)}. Avant : ${formatSeconds(before!)}.`
      : kind === 'first'
        ? `Premier temps établi : ${formatSeconds(ms)}.`
        : `${formatSeconds(ms)}. Ton record reste à ${formatSeconds(before!)}.`,
  )
  if (beaten) {
    records.value += 1
    cheer()
    sounds.play('xp')
  }
  await record('sprint_said', {
    themeId: props.theme.id,
    wordId: word.value.id,
    ms,
    ...(sentence.value ? { sentence: true as const } : {}),
  })
}

async function next(): Promise<void> {
  if (!last.value) {
    index.value += 1
    phase.value = 'ready'
    outcome.value = null
    emit('progress', index.value + 1, total)
    return
  }
  if (finished) return
  finished = true
  // Une série sans aucune phrase validée ne compte pas
  if (validated.value > 0) await record('sprint_completed', { themeId: props.theme.id })
  finale()
  const said = validated.value
  const recordsText =
    records.value > 0
      ? `, ${records.value} record${records.value > 1 ? 's' : ''} battu${records.value > 1 ? 's' : ''}`
      : ''
  emit('done', {
    summary: `Phrase la plus rapide : ${said} phrase${said > 1 ? 's' : ''} sur ${total}${recordsText}`,
  })
}

function skip(): void {
  stopTimer()
  outcome.value = null
  phase.value = 'done'
}

emit('progress', 1, total)

onBeforeUnmount(stopTimer)
</script>

<template>
  <div class="sprint">
    <p class="kicker">
      Phrase la plus rapide · {{ index + 1 }} sur {{ total }} · {{ theme.title }}
    </p>

    <section class="card" :data-phase="phase" aria-label="Phrase à dire">
      <template v-if="phase === 'ready'">
        <p v-if="voice.offline" class="tag">
          Hors ligne, je ne peux pas vérifier ta voix : le chrono demande le réseau.
        </p>
        <p v-else class="tag">Prêt ? La phrase s'affiche au top.</p>
        <p class="big mask" aria-hidden="true">· · ·</p>
        <p v-if="personalBest !== undefined" class="best">
          Ton record : <b>{{ formatSeconds(personalBest) }}</b>
        </p>
        <p v-else class="best">Pas encore de record sur cette phrase.</p>
      </template>
      <template v-else>
        <p class="tag">Dis-la le plus vite possible</p>
        <SentenceText
          class="big"
          :class="{ long: saying.text.length > 24, longest: saying.text.length > 45 }"
          :word="word"
          :missing="missing"
          :data-word="word.id"
        />
        <p class="pron-line">
          <b v-if="sentence" lang="en">{{ word.en }}</b>
          <PronText :text="word.pron" :level="pronLevel(theme, word.id)" />
        </p>
        <p class="chrono" role="timer" :aria-label="`Chrono : ${formatSeconds(elapsed)}`">
          {{ formatSeconds(elapsed) }}
        </p>
      </template>
    </section>

    <p v-if="phase === 'done' && outcome" class="verdict" :data-kind="outcome.kind">
      <template v-if="outcome.kind === 'record'">
        Nouveau record ! <small>Avant : {{ formatSeconds(before!) }}</small>
      </template>
      <template v-else-if="outcome.kind === 'first'">Premier temps établi.</template>
      <template v-else-if="outcome.kind === 'slower'">
        Ton record reste à {{ formatSeconds(before!) }}.
      </template>
      <template v-else>Temps non compté : trop long ou trop court.</template>
    </p>

    <div v-if="phase === 'running'" class="say thumb-foot thumb-foot--tall">
      <BpButton variant="ghost" @click="skip">Passer cette phrase</BpButton>
      <MicButton
        v-model:missing="missing"
        :expected="saying.text"
        :required="saying.required"
        :allow-said="false"
        idle-help="Garde le doigt sur le micro et dis toute la phrase, tout de suite."
        @result="onResult"
      />
    </div>

    <div v-if="phase === 'ready' || phase === 'done'" class="foot thumb-foot">
      <BpButton v-if="phase === 'ready' && voice.offline" @click="skip">
        Passer cette phrase
      </BpButton>
      <BpButton v-else-if="phase === 'ready'" @click="go">Go !</BpButton>
      <BpButton v-else-if="phase === 'done'" @click="next">
        {{ last ? 'Terminer' : 'Phrase suivante' }}
      </BpButton>
    </div>
  </div>
</template>

<style scoped>
.sprint {
  display: flex;
  flex-direction: column;
  gap: 16px;
  flex: 1;
}

.kicker {
  color: var(--muted);
  font-weight: 700;
  font-size: var(--text-14);
}

.card {
  position: relative;
  overflow: hidden;
  border-radius: var(--r-l);
  padding: 20px;
  background: var(--lagoon);
  color: var(--on-lagoon);
  --mark-ink: currentColor;
  --mark-line: var(--sun);
  --missing-ink: var(--lagoon);
  --missing-ground: var(--on-lagoon);
  box-shadow: var(--shadow-ticket);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.card::after {
  content: '';
  position: absolute;
  right: -40px;
  top: -40px;
  width: 140px;
  height: 140px;
  border-radius: 50%;
  border: 16px solid rgb(255 255 255 / 0.14);
  pointer-events: none;
}

.tag {
  font-weight: 700;
  font-size: var(--text-14);
  opacity: 0.9;
}

.big {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: clamp(var(--text-32), 11vw, var(--text-48));
  line-height: 1.05;
}

/* Une phrase d'exemple entière : le chrono et le micro restent à l'écran */
.big.long {
  font-size: var(--text-30);
  line-height: 1.15;
}

.big.longest {
  font-size: var(--text-26);
}

.mask {
  letter-spacing: 0.2em;
  opacity: 0.6;
}

.pron-line {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
}

.pron-line,
.best {
  font-weight: 600;
  opacity: 0.9;
}

.chrono {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-40);
  line-height: 1;
  font-variant-numeric: tabular-nums;
  color: var(--sun);
}

.verdict {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-26);
  line-height: 1.15;
  text-align: center;
}

.verdict small {
  display: block;
  font-family: var(--f-body);
  font-weight: 600;
  font-size: var(--text-15);
  color: var(--muted);
}

.verdict[data-kind='record'] {
  color: var(--ok-deep);
  animation: pop var(--t-mid) var(--ease-bounce);
}

.verdict[data-kind='invalid'] {
  color: var(--muted);
  font-size: var(--text-18);
}

.say {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  margin-top: auto;
}

.foot {
  margin-top: auto;
  min-height: var(--tap-main);
}

@keyframes pop {
  0% {
    transform: scale(0.8);
  }
}
</style>
