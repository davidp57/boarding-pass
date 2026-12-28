<script setup lang="ts">
// Séance de 10 minutes (BIZ-006). Trois temps :
// 1. l'embarquement : le programme du jour, composé par `buildSession`, avec sa durée ;
// 2. le vol : les activités s'enchaînent seules, sous une barre de progression façon vol ;
// 3. le bilan : XP gagnée, niveau, tampons, série, missions (`sessionReport`).
// Chaque activité enregistre elle-même ses événements : quitter en cours de route ne perd rien.
// La séance n'enregistre que `session_completed`, quand toutes les étapes sont faites.
// Une séance commencée se garde sur l'appareil à chaque pas : mise en pause, ou coupée par un appel
// ou un rechargement, elle reprend le jour même au début de l'étape atteinte (`?reprise=1`).
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { GapDialogue, ListeningQuiz, PlayScene, WordCards, type ActivityResult } from '@/activities'
import { plural } from '@/components/progress/labels'
import { destination } from '@/components/themes/departures'
import ResumeSession from '@/components/session/ResumeSession.vue'
import { useThemeContent } from '@/components/themes/useThemeContent'
import { useSavedSession } from '@/components/session/useSavedSession'
import { BottomSheet, BpButton, IconButton, LoadState, SwitchToggle } from '@/components/ui'
import { provideSilentMode, useMicHold } from '@/components/voice'
import { getAllLevels, getTheme, getThemeFile, themes } from '@/content/themes'
import type { CallsignChoice } from '@/core/callsign'
import {
  buildSession,
  eventsDuring,
  sessionReportOver,
  stepXp,
  wordsSaid,
  xpDuring,
  type SessionPlan,
  type SessionReport,
  type SessionSpan,
  type SessionStep,
} from '@/core/session'
import { accorder, computeState, type GameState } from '@/core/state'
import { applyUpdate, updateAvailable, updating } from '@/services/pwa/register'
import { requestDurableStorage } from '@/services/pwa/storage'
import { useScreenAwake } from '@/services/pwa/wakeLock'
import { useAuthStore } from '@/stores/auth'
import { useGameStore } from '@/stores/game'
import { useProfileStore } from '@/stores/profile'
import type { Word } from '@/types/generated/theme'

import FlightProgress from './session/FlightProgress.vue'
import SessionSummary, { type SummaryLine } from './session/SessionSummary.vue'

const route = useRoute()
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

/** La séance pioche dans tous les thèmes à bord : leur contenu passe avant le programme. */
const aboard = computed(() => profileStore.profile?.activeThemes ?? [])
const { status: contentStatus, retry: retryContent } = useThemeContent(() => aboard.value)

/** Programme proposé tant que la séance n'a pas commencé ; figé au départ. */
const preview = computed<SessionPlan | null>(() => {
  const state = game.state
  const profile = playerProfile.value
  if (!state || !profile || game.today === null) return null
  if (contentStatus.value !== 'ready') return null
  const files = aboard.value.flatMap((id) => getThemeFile(id, {}) ?? [])
  return buildSession(state, files, profile, game.today, { seed: seed.value })
})
const phase = ref<'board' | 'flight' | 'summary'>('board')
/** « Je ne peux pas parler » : choisi au départ, pour cette séance seulement. */
const silent = ref(false)
provideSilentMode(silent)
// Le flux du micro reste ouvert pendant tout le vol, d'une activité à l'autre, jusqu'au bilan
useMicHold(() => phase.value === 'flight' && !silent.value)
useScreenAwake(() => phase.value === 'flight')
const plan = ref<SessionPlan | null>(null)
const index = ref(0)
const fraction = ref(0)
/** Début de chaque étape commencée, puis la fin de la séance (voir `instant`). */
const marks: number[] = []
const results: ActivityResult[] = []
// Moments joués avant la dernière reprise, et début de celui en cours
let played: SessionSpan[] = []
let since = 0
// Jour du départ : le bilan compare les missions de ce jour-là, même passé minuit
const startDay = ref<string | null>(null)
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

/** « Embarquer » : seul départ d'une nouvelle séance, d'où que l'on vienne. */
function embark(): void {
  // Une seule séance se garde : celle en pause ne se remplace pas sans le demander
  if (saved.value) replacing.value = true
  else start()
}

function start(): void {
  if (!preview.value || preview.value.steps.length === 0) return
  replacing.value = false
  plan.value = preview.value
  callsign.value = profileStore.profile?.callsign
  index.value = 0
  fraction.value = 0
  since = instant()
  played = []
  marks.splice(0, marks.length, since)
  results.length = 0
  startDay.value = game.today
  landing = false
  phase.value = 'flight'
}

// La pause et la reprise

const { saved, save, forget } = useSavedSession()
/** La feuille « Tu as une séance en pause ». */
const replacing = ref(false)

/** Moments joués, celui en cours compris. */
function spans(): SessionSpan[] {
  return [...played, { from: since, to: instant() }]
}

/** Quelque chose est déjà fait : avant, il n'y a rien à garder ni à montrer. */
function begun(): boolean {
  return results.length > 0 || eventsDuring(game.events, spans()).length > 0
}

/** Garde la séance en vol sur l'appareil. */
function keep(): void {
  if (phase.value !== 'flight' || landing || !plan.value || startDay.value === null) return
  if (!begun()) return
  save({
    version: 1,
    day: startDay.value,
    plan: plan.value,
    callsign: callsign.value ?? null,
    silent: silent.value,
    done: results.map((result) => result.summary),
    marks: [...marks],
    spans: spans(),
  })
}

// À chaque action écrite au journal : une page tuée sans prévenir ne perd que le geste en cours
watch(() => game.events, keep)
function onHidden(): void {
  if (document.visibilityState === 'hidden') keep()
}
onMounted(() => document.addEventListener('visibilitychange', onHidden))
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onHidden)
  keep()
})

/** Reprend la séance en pause au début de l'étape atteinte. */
function resume(): void {
  const session = saved.value
  if (!session) return
  replacing.value = false
  plan.value = session.plan
  callsign.value = session.callsign
  // « Je ne peux pas parler » peut aussi se choisir sur l'écran du programme, juste avant de reprendre
  silent.value = silent.value || session.silent
  index.value = session.done.length
  fraction.value = 0
  since = instant()
  played = session.spans
  marks.splice(0, marks.length, ...session.marks)
  results.splice(0, results.length, ...session.done.map((summary) => ({ summary })))
  startDay.value = session.day
  landing = false
  phase.value = 'flight'
}

// Venue de « Reprendre ma séance » ; le profil et le journal peuvent arriver après l'écran
watch(
  () => phase.value === 'board' && Boolean(route.query.reprise) && saved.value !== null,
  (wanted) => wanted && resume(),
  { immediate: true },
)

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
    keep()
    return
  }
  marks.push(instant())
  landing = true
  forget()
  try {
    await game.record('session_completed', {})
  } catch (error) {
    console.warn('Événement session_completed non enregistré', error)
  }
  // Une séance finie vaut d'être gardée : c'est le moment de demander un stockage durable
  void requestDurableStorage()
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
  const day = startDay.value ?? game.today
  if (!profile || day === null) return null
  const before = game.events.filter((event) => Date.parse(event.ts) < instant)
  return computeState(before, profile, themes, day)
}

function showSummary(): void {
  const end = instant()
  const moments = spans()
  // Un état par instant : le bilan relit souvent les mêmes bornes
  const states = new Map<number, GameState | null>()
  const at = (when: number) => {
    if (!states.has(when)) states.set(when, stateAt(when))
    return states.get(when)!
  }
  if (!at(end)) {
    void router.push({ name: 'home' })
    return
  }
  const steps = plan.value?.steps ?? []
  finished.value = results.length === steps.length
  report.value = sessionReportOver(
    moments.map(({ from, to }) => ({ before: at(from), after: at(to) })),
  )
  const xpAt = (when: number) => at(when).xp.total
  const xp = stepXp((when) => xpDuring(xpAt, moments, when), marks, results.length, end)
  lines.value = results.map((result, n) => ({ label: result.summary, xp: xp.steps[n]! }))
  // Séance interrompue au milieu d'une étape : ce qu'elle a déjà rapporté compte aussi
  const current = steps[results.length]
  if (!finished.value && current && xp.current > 0)
    lines.value.push({ label: `${STEP_LABELS[current.kind]}, en cours`, xp: xp.current })
  saidCount.value = wordsSaid(eventsDuring(game.events, moments))
  const flown = moments.reduce((sum, { from, to }) => sum + to - from, 0)
  const elapsed = Math.max(1, Math.round(flown / 60_000))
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

const leaving = ref(false)
/** Passé minuit, la séance de la veille ne reprend plus. */
const canPause = computed(() => startDay.value === game.today)

/** Quitter : en vol, pause ou abandon ; avant toute action, l'accueil. */
function quit(): void {
  if (landing) return
  if (phase.value === 'flight' && begun()) {
    leaving.value = true
    return
  }
  void leave()
}

/** La séance attend sur l'appareil ; l'accueil propose de la reprendre. */
function pause(): void {
  keep()
  leaving.value = false
  void router.push({ name: 'home' })
}

/** La séance s'arrête là : bilan de ce qui est fait. */
function abandon(): void {
  if (landing || phase.value !== 'flight') return
  leaving.value = false
  forget()
  showSummary()
}

let gone = false
onBeforeUnmount(() => (gone = true))

async function leave(): Promise<void> {
  // Fin de séance : un moment calme pour installer une nouvelle version de l'app
  if (phase.value === 'summary' && updateAvailable.value) {
    await applyUpdate()
    // Toujours là : le rechargement n'est pas venu, et le bouton mène quand même à l'accueil. Sauf
    // si l'apprenant est déjà parti ailleurs
    if (gone) return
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
        <LoadState
          v-if="contentStatus !== 'ready'"
          :failed="contentStatus === 'failed'"
          :retry="retryContent"
        />
        <p v-else class="lead">Chargement de ta progression…</p>
      </template>
      <template v-else-if="preview.steps.length === 0">
        <h1>Choisis une destination</h1>
        <p class="lead">
          Ta séance pioche dans tes thèmes à bord, et tu n’en as aucun. Choisis-en un dans l’onglet
          Thèmes pour embarquer.
        </p>
        <div class="actions">
          <BpButton :to="{ name: 'themes' }">Choisir mes thèmes</BpButton>
        </div>
      </template>
      <template v-else>
        <p class="kicker">Vol du jour · {{ place }}</p>
        <h1>Ta séance de {{ minutes(preview.seconds) }}</h1>
        <p class="lead">
          {{
            preview.exhausted
              ? 'Tu as vu tous les mots de ce thème : on révise les plus anciens.'
              : `${preview.steps.length} escales${silent ? '' : ', et tu parles à chacune'}. Tu peux t’arrêter quand tu veux : ce qui est fait reste gagné.`
          }}
        </p>
        <ResumeSession />
        <ol class="plan">
          <li v-for="(s, n) in preview.steps" :key="n">
            <span class="num" aria-hidden="true">{{ n + 1 }}</span>
            <span class="what">{{ STEP_LABELS[s.kind] }}</span>
            <small>{{ stepLine(s) }} · {{ minutes(s.seconds) }}</small>
          </li>
        </ol>
        <div class="actions thumb-foot">
          <SwitchToggle
            v-model="silent"
            label="Je ne peux pas parler"
            hint="Tu écoutes, puis tu touches « Je l’ai dit ». Sans micro."
          />
          <BpButton :variant="saved ? 'ghost' : 'primary'" block @click="embark"
            >Embarquer</BpButton
          >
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
      :updating="updating"
      @leave="leave"
    />

    <BottomSheet v-model:open="leaving" title="Tu t’arrêtes là ?">
      <template v-if="canPause">
        <p class="lead">
          En pause, ta séance t’attend sur ce téléphone jusqu’à ce soir. Tu reprendras au début de
          l’étape en cours.
        </p>
        <BpButton @click="pause">Mettre en pause</BpButton>
      </template>
      <p v-else class="lead">
        Il est minuit passé : cette séance ne pourra pas reprendre. Ce que tu as fait reste gagné.
      </p>
      <BpButton variant="ghost" @click="abandon">Abandonner</BpButton>
    </BottomSheet>

    <BottomSheet v-model:open="replacing" title="Tu as une séance en pause">
      <p class="lead">
        Si tu en commences une nouvelle, tu ne pourras plus la reprendre. Ce que tu as déjà fait
        reste gagné.
      </p>
      <BpButton @click="resume">Reprendre ma séance</BpButton>
      <BpButton variant="ghost" @click="start">Commencer une nouvelle séance</BpButton>
      <BpButton variant="ghost" @click="replacing = false">Annuler</BpButton>
    </BottomSheet>
  </div>
</template>

<style scoped>
.session {
  display: flex;
  flex-direction: column;
  /* La coquille (`AppLayout`) fait déjà la hauteur de l'écran, bandeau hors ligne compris */
  flex: 1;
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
  font-size: var(--text-38);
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
  grid-template-columns: calc(32px + var(--text-grow)) 1fr;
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
  width: calc(32px + var(--text-grow));
  height: calc(32px + var(--text-grow));
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-18);
  border: 2px solid var(--line);
}

.actions {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: var(--gap-s);
}
</style>
