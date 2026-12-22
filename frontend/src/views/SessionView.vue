<script setup lang="ts">
// Séance de 10 minutes (BIZ-006). Trois temps :
// 1. l'embarquement : le programme du jour, composé par `buildSession`, avec sa durée ;
// 2. le vol : les activités s'enchaînent seules, sous une barre de progression façon vol ;
// 3. le bilan : XP gagnée, niveau, tampons, série, missions (`sessionReport`).
// Chaque activité enregistre elle-même ses événements : quitter en cours de route ne perd rien.
// La séance n'enregistre que `session_completed`, quand toutes les étapes sont faites.
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'

import { GapDialogue, ListeningQuiz, PlayScene, WordCards, type ActivityResult } from '@/activities'
import { plural } from '@/components/progress/labels'
import { destination } from '@/components/themes/departures'
import { BpButton, IconButton } from '@/components/ui'
import { useMicHold } from '@/components/voice'
import { getAllLevels, getTheme, getThemeFile, themes } from '@/content/themes'
import type { CallsignChoice } from '@/core/callsign'
import {
  buildSession,
  eventsSince,
  sessionReport,
  stepXp,
  wordsSaid,
  type SessionPlan,
  type SessionReport,
  type SessionStep,
} from '@/core/session'
import { accorder, computeState, type GameState } from '@/core/state'
import { applyUpdate, updateAvailable } from '@/services/pwa/register'
import { useAuthStore } from '@/stores/auth'
import { useGameStore } from '@/stores/game'
import { useProfileStore } from '@/stores/profile'
import type { Word } from '@/types/generated/theme'

import FlightProgress from './session/FlightProgress.vue'
import SessionSummary, { type SummaryLine } from './session/SessionSummary.vue'

const router = useRouter()
const game = useGameStore()
const auth = useAuthStore()
const profileStore = useProfileStore()

const STEP_LABELS: Record<SessionStep['kind'], string> = {
  review: 'Révisions',
  words: 'Mots nouveaux',
  quiz: 'Quiz d’écoute',
  gaps: 'Dialogue à trous',
  scene: 'Joue la scène',
  final: 'Dis-le en anglais',
}

const playerProfile = computed(() => {
  const profile = profileStore.profile
  const account = auth.account
  return profile && account ? { ...profile, id: String(account.id) } : null
})

// Une graine par ouverture de l'écran : deux séances du même jour ne tirent pas le même dialogue
const seed = ref(`${Date.now()}`)

/** Programme proposé tant que la séance n'a pas commencé ; figé au départ. */
const preview = computed<SessionPlan | null>(() => {
  const state = game.state
  const profile = playerProfile.value
  if (!state || !profile || game.today === null) return null
  return buildSession(state, themes, profile, game.today, { seed: seed.value })
})
const phase = ref<'board' | 'flight' | 'summary'>('board')
// Le flux du micro reste ouvert pendant tout le vol, d'une activité à l'autre, jusqu'au bilan
useMicHold(() => phase.value === 'flight')
const plan = ref<SessionPlan | null>(null)
const index = ref(0)
const fraction = ref(0)
/** Début de chaque étape commencée, puis la fin de la séance (voir `instant`). */
const marks: number[] = []
const results: ActivityResult[] = []
// Jour du départ : le bilan compare les missions de ce jour-là, même passé minuit
let startDay: string | null = null
// Dernière étape finie, `session_completed` en cours d'écriture : la croix n'a plus à agir
let landing = false

const step = computed(() => plan.value?.steps[index.value])
// Indicatif du départ : changé dans les réglages d'un autre appareil, il attend la séance suivante
const callsign = ref<string | null>()
const choice = computed<CallsignChoice>(() =>
  phase.value === 'board' ? (profileStore.profile ?? {}) : { callsign: callsign.value },
)
// Les révisions portent sur tous les niveaux ; le reste vient du niveau joué du thème
const theme = computed(() => {
  const s = step.value
  if (!s) return undefined
  const level = plan.value?.level
  return s.kind === 'review' || !level
    ? getAllLevels(s.themeId, choice.value)
    : getTheme(s.themeId, choice.value, level)
})
const mainTheme = computed(() => {
  const id = (plan.value ?? preview.value)?.themeId
  return id ? getThemeFile(id, choice.value) : undefined
})
const place = computed(() => (mainTheme.value ? destination(mainTheme.value.title) : ''))
const labels = computed(() => (plan.value?.steps ?? []).map((s) => STEP_LABELS[s.kind]))

function minutes(seconds: number): string {
  const m = Math.max(1, Math.round(seconds / 60))
  return `${m} min`
}

function wordsOf(s: SessionStep): Word[] {
  if (!('wordIds' in s)) return []
  const words = getAllLevels(s.themeId, choice.value)?.words ?? []
  return s.wordIds.flatMap((id) => words.find((w) => w.id === id) ?? [])
}

function dialogueOf(s: SessionStep) {
  if (!('dialogueId' in s)) return undefined
  return getAllLevels(s.themeId, choice.value)?.dialogues.find((d) => d.id === s.dialogueId)
}

function stepLine(s: SessionStep): string {
  const n = 'wordIds' in s ? s.wordIds.length : 0
  const genre = profileStore.profile?.genre ?? 'neutre'
  switch (s.kind) {
    case 'review':
      return `Revoir ${plural(n, 'mot')}`
    case 'words':
      return plural(n, 'mot nouveau', 'mots nouveaux')
    case 'quiz':
      return `${plural(n, 'mot')} à reconnaître`
    case 'final':
      return `${plural(n, 'mot')} à dire de mémoire`
    default:
      return accorder(dialogueOf(s)?.title ?? '', genre)
  }
}

function start(): void {
  if (!preview.value || preview.value.steps.length === 0) return
  plan.value = preview.value
  callsign.value = profileStore.profile?.callsign
  index.value = 0
  fraction.value = 0
  marks.splice(0, marks.length, instant())
  results.length = 0
  startDay = game.today
  landing = false
  phase.value = 'flight'
}

function onProgress(current: number, total: number): void {
  fraction.value = total > 0 ? (current - 1) / total : 0
}

/**
 * Écouteurs de l'activité de l'étape `n`, liés au rendu : une fin annoncée deux fois par la même
 * activité (double appui) arrive avec son propre `n` et ne fait pas sauter l'étape suivante.
 */
function listeners(n: number) {
  return { progress: onProgress, done: (result: ActivityResult) => void onDone(result, n) }
}

async function onDone(result: ActivityResult, n: number): Promise<void> {
  if (phase.value !== 'flight' || n !== results.length) return
  results.push(result)
  const steps = plan.value?.steps ?? []
  if (index.value < steps.length - 1) {
    index.value += 1
    fraction.value = 0
    marks.push(instant())
    return
  }
  marks.push(instant())
  landing = true
  try {
    await game.record('session_completed', {})
  } catch (error) {
    console.warn('Événement session_completed non enregistré', error)
  }
  showSummary()
}

// Le bilan

const report = ref<SessionReport | null>(null)
const finished = ref(false)
const lines = ref<SummaryLine[]>([])
const saidCount = ref(0)
const subtitle = ref('')

/**
 * Borne de temps : la milliseconde qui suit maintenant. Un événement enregistré jusqu'ici a un
 * horodatage strictement inférieur, et compte donc avant la borne.
 */
function instant(): number {
  return Date.now() + 1
}

/** État du jeu tel qu'il était à un instant : les événements antérieurs seulement. */
function stateAt(instant: number): GameState | null {
  const profile = playerProfile.value
  const day = startDay ?? game.today
  if (!profile || day === null) return null
  const before = game.events.filter((event) => Date.parse(event.ts) < instant)
  return computeState(before, profile, themes, day)
}

function showSummary(): void {
  const end = instant()
  const before = stateAt(marks[0]!)
  const after = stateAt(end)
  if (!before || !after) {
    void router.push({ name: 'home' })
    return
  }
  const steps = plan.value?.steps ?? []
  finished.value = results.length === steps.length
  report.value = sessionReport(before, after)
  const xp = stepXp((at) => stateAt(at)?.xp.total ?? 0, marks, results.length, end)
  lines.value = results.map((result, n) => ({ label: result.summary, xp: xp.steps[n]! }))
  // Séance interrompue au milieu d'une étape : ce qu'elle a déjà rapporté compte aussi
  const current = steps[results.length]
  if (!finished.value && current && xp.current > 0)
    lines.value.push({ label: `${STEP_LABELS[current.kind]}, en cours`, xp: xp.current })
  saidCount.value = wordsSaid(eventsSince(game.events, marks[0]!))
  const elapsed = Math.max(1, Math.round((end - marks[0]!) / 60_000))
  const dialogue = steps
    .slice(0, results.length)
    .find((s) => s.kind === 'gaps' || s.kind === 'scene')
  subtitle.value = [
    plural(elapsed, 'minute'),
    plural(saidCount.value, 'mot dit', 'mots dits'),
    dialogue ? (dialogue.kind === 'scene' ? 'une scène jouée' : 'un dialogue complété') : '',
  ]
    .filter(Boolean)
    .join(', ')
  phase.value = 'summary'
}

/** Quitter : en vol, le bilan de ce qui est déjà fait ; avant toute action, l'accueil. */
function quit(): void {
  if (landing) return
  if (phase.value === 'flight') {
    const acted = eventsSince(game.events, marks[0]!).length > 0
    if (results.length > 0 || acted) {
      showSummary()
      return
    }
  }
  void leave()
}

async function leave(): Promise<void> {
  // Fin de séance : un moment calme pour installer une nouvelle version de l'app
  if (phase.value === 'summary' && updateAvailable.value) {
    await applyUpdate()
    return
  }
  await router.push({ name: 'home' })
}
</script>

<template>
  <div class="session">
    <header v-if="phase !== 'summary'" class="top">
      <IconButton icon="close" label="Quitter la séance" @click="quit" />
      <FlightProgress
        v-if="phase === 'flight' && plan"
        :steps="labels"
        :current="index"
        :fraction="fraction"
        :to="place"
      />
    </header>

    <div v-if="phase === 'board'" class="body board">
      <template v-if="!preview">
        <h1>Ta séance se prépare</h1>
        <p class="lead">Chargement de ta progression…</p>
      </template>
      <template v-else-if="preview.steps.length === 0">
        <h1>Choisis une destination</h1>
        <p class="lead">
          Ta séance pioche dans tes thèmes à bord, et tu n’en as aucun. Choisis-en un dans les
          réglages pour embarquer.
        </p>
        <div class="actions">
          <BpButton :to="{ name: 'settings', hash: '#s-themes' }">Choisir mes thèmes</BpButton>
        </div>
      </template>
      <template v-else>
        <p class="kicker">Vol du jour · {{ place }}</p>
        <h1>Ta séance de {{ minutes(preview.seconds) }}</h1>
        <p class="lead">
          {{
            preview.exhausted
              ? 'Tu as vu tous les mots de ce thème : on révise les plus anciens.'
              : `${preview.steps.length} escales, et tu parles à chacune. Tu peux t’arrêter quand tu veux : ce qui est fait reste gagné.`
          }}
        </p>
        <ol class="plan">
          <li v-for="(s, n) in preview.steps" :key="n">
            <span class="num" aria-hidden="true">{{ n + 1 }}</span>
            <span class="what">{{ STEP_LABELS[s.kind] }}</span>
            <small>{{ stepLine(s) }} · {{ minutes(s.seconds) }}</small>
          </li>
        </ol>
        <div class="actions thumb-foot">
          <BpButton @click="start">Embarquer</BpButton>
        </div>
      </template>
    </div>

    <div v-else-if="phase === 'flight' && step && theme" class="body">
      <WordCards
        v-if="step.kind === 'review' || step.kind === 'words'"
        :key="index"
        :theme="theme"
        :words="wordsOf(step)"
        :review="step.kind === 'review'"
        v-on="listeners(index)"
      />
      <ListeningQuiz
        v-else-if="step.kind === 'quiz' || step.kind === 'final'"
        :key="index"
        :theme="theme"
        :words="wordsOf(step)"
        :reverse="step.kind === 'final'"
        v-on="listeners(index)"
      />
      <GapDialogue
        v-else-if="step.kind === 'gaps' && dialogueOf(step)"
        :key="index"
        :theme="theme"
        :dialogue="dialogueOf(step)!"
        v-on="listeners(index)"
      />
      <PlayScene
        v-else-if="step.kind === 'scene' && dialogueOf(step)"
        :key="index"
        :theme="theme"
        :dialogue="dialogueOf(step)!"
        v-on="listeners(index)"
      />
    </div>

    <SessionSummary
      v-else-if="phase === 'summary' && report"
      :report="report"
      :finished="finished"
      :lines="lines"
      :words-said="saidCount"
      :place="place"
      :subtitle="subtitle"
      @leave="leave"
    />
  </div>
</template>

<style scoped>
.session {
  display: flex;
  flex-direction: column;
  min-height: 100svh;
  min-height: 100dvh;
}

.top {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px var(--gutter);
}

.body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 4px var(--gutter) 20px;
}

.board {
  gap: var(--gap);
}

h1 {
  font-size: 38px;
}

.kicker {
  margin: 0;
  color: var(--tangerine-ink);
  font-weight: 700;
}

.lead {
  margin: 0;
  color: var(--muted);
}

.plan {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.plan li {
  display: grid;
  grid-template-columns: 32px 1fr;
  align-items: center;
  column-gap: 12px;
  padding: 10px 14px;
  border-radius: var(--r-m);
  background: var(--sunk);
}

.what {
  font-weight: 700;
}

.plan small {
  grid-column: 2;
  color: var(--muted);
  font-weight: 600;
}

.num {
  grid-row: span 2;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-family: var(--f-display);
  font-weight: 800;
  font-size: 18px;
  border: 2px solid var(--line);
}

.actions {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: var(--gap-s);
}
</style>
