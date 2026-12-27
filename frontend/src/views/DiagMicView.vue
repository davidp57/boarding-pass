<script setup lang="ts">
// Diagnostic du micro (`/diag-micro`, lien dans « Voix et micro ») : des essais d'écoute à la
// demande, avec en direct les événements reçus du navigateur et l'état des pistes du micro.
// Pensé pour être lu sur un téléphone : le verdict de chaque essai en tête, le journal en
// dessous, et un bouton qui copie tout pour l'envoyer.
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'

import MicCompare from '@/components/diag/MicCompare.vue'
import BpButton from '@/components/ui/BpButton.vue'
import BpCard from '@/components/ui/BpCard.vue'
import ScreenHeader from '@/components/ui/ScreenHeader.vue'
import { toast } from '@/components/ui/toasts'
import { VERSION_LABEL } from '@/services/version'
import { finishListening, isAsrAvailable, stopListening } from '@/services/voice/asr'
import {
  essayVerdict,
  ESSAYS,
  heardCount,
  prepareDiagnostic,
  runStep,
  type DiagEssay,
  type StepOutcome,
  type Verdict,
} from '@/services/voice/diagnostic'
import { voiceDestination } from '@/services/voice/privacy'
import { cancelRecording, isRecordingAvailable, openTrackCount } from '@/services/voice/recorder'
import { activeStrategy, getAsrMode } from '@/services/voice/strategy'
import { stopSpeaking } from '@/services/voice/tts'

const startedAt = performance.now()
const lines = ref<string[]>([])
const outcomes = reactive<Record<string, StepOutcome[]>>(
  Object.fromEntries(ESSAYS.map((essay) => [essay.id, []])),
)
const running = ref<string | null>(null)
const tracks = ref(openTrackCount())
/** Une prise de la comparaison des réglages tient le micro. */
const comparing = ref(false)
const compared = ref<string[]>([])

function stamp(): string {
  return `+${((performance.now() - startedAt) / 1000).toFixed(3)} s`
}

function log(text: string, prefix = ''): void {
  lines.value.push(`${stamp()}  ${prefix}${text}`)
}

onMounted(() => {
  log(`Boarding Pass ${VERSION_LABEL}`)
  log(`navigateur : ${navigator.userAgent}`)
  log(`reconnaissance vocale : ${isAsrAvailable() ? 'oui' : 'non'}`)
  log(`enregistreur : ${isRecordingAvailable() ? 'oui' : 'non'}`)
  log(`reconnaissance de l'app : ${activeStrategy()} (réglage ${getAsrMode()})`)
  void prepareDiagnostic().then((ok) => log(`fichiers audio : ${ok ? 'oui' : 'non'}`))
})

onBeforeUnmount(() => {
  stopListening()
  stopSpeaking()
  void cancelRecording()
})

function verdict(essay: DiagEssay): Verdict {
  return essayVerdict(essay, outcomes[essay.id] ?? [])
}

const ICONS: Record<Verdict, string> = { ok: '✅', ko: '❌', pending: '⏳' }

function summary(essay: DiagEssay): string {
  const done = outcomes[essay.id] ?? []
  if (done.length === 0) return 'pas encore fait'
  const { heard, total } = heardCount(essay, done)
  const listened = essay.steps.filter((step, i) => step.kind !== 'play' && done[i]).length
  const trips = done.flatMap((outcome) =>
    outcome.roundTripMs === undefined ? [] : [outcome.roundTripMs],
  )
  const tripText = trips.length ? `, aller-retour ${trips.join(', ')} ms` : ''
  const text = `${heard}/${total} entendue${heard > 1 ? 's' : ''}${tripText}`
  return listened < total ? `${text} (en cours)` : text
}

const summaryText = computed(() =>
  ESSAYS.map((essay) => `${ICONS[verdict(essay)]} ${essay.title} : ${summary(essay)}`),
)

function stepLabel(essay: DiagEssay): string {
  const done = outcomes[essay.id]?.length ?? 0
  const step = essay.steps[done]
  if (!step) return 'Essai fini'
  const position = `${done + 1}/${essay.steps.length}`
  return step.kind === 'play' ? `Jouer la phrase (${position})` : `Écouter (${position})`
}

function stepHint(essay: DiagEssay): string | null {
  const step = essay.steps[outcomes[essay.id]?.length ?? 0]
  if (!step) return null
  return step.word ? `Dis : « ${step.word} »` : 'Écoute la phrase en entier.'
}

function onStep(essay: DiagEssay): void {
  const done = outcomes[essay.id]!
  const index = done.length
  const step = essay.steps[index]
  if (!step || running.value) return
  const number = ESSAYS.indexOf(essay) + 1
  const prefix = `essai ${number} · étape ${index + 1}/${essay.steps.length} · `
  running.value = essay.id
  log(`── ${essay.title}, étape ${index + 1}`, prefix)
  // L'étape part tout de suite, dans le geste (contrainte d'iOS)
  void runStep(step, (text) => log(text, prefix)).then((outcome) => {
    done.push(outcome)
    const verdictText = outcome.heard
      ? `✅ ${outcome.text ? `« ${outcome.text} »` : 'fini'}`
      : `❌ ${outcome.error ?? 'rien reçu'}`
    log(verdictText, prefix)
    running.value = null
    tracks.value = openTrackCount()
  })
}

/** L'étape en cours d'un essai est une écoute par le serveur. */
function serverStep(essay: DiagEssay): boolean {
  return essay.steps[outcomes[essay.id]?.length ?? 0]?.kind === 'server'
}

function onStop(): void {
  stopListening()
  stopSpeaking()
}

function onCompareBusy(value: boolean): void {
  comparing.value = value
  tracks.value = openTrackCount()
}

function restart(essay: DiagEssay): void {
  outcomes[essay.id] = []
  log(`── ${essay.title} : recommencé`)
}

async function copyJournal(): Promise<void> {
  const text = [
    'Diagnostic du micro · Boarding Pass',
    new Date().toISOString(),
    '',
    ...summaryText.value,
    '',
    ...(compared.value.length > 0 ? ['Réglages du micro', ...compared.value, ''] : []),
    ...lines.value,
  ].join('\n')
  try {
    await navigator.clipboard.writeText(text)
    toast('Journal copié.', { tone: 'ok' })
  } catch {
    toast('La copie a échoué : sélectionne le journal à la main.', { tone: 'bad' })
  }
}
</script>

<template>
  <div class="diag">
    <ScreenHeader
      title="Diagnostic du micro"
      :back="{ name: 'settings-voice' }"
      back-label="Retour"
    />
    <div class="body">
      <BpCard tone="surface">
        <ul class="summary" aria-live="polite">
          <li v-for="line in summaryText" :key="line">{{ line }}</li>
        </ul>
        <p class="tracks">Pistes du micro ouvertes : {{ tracks }}</p>
      </BpCard>

      <MicCompare
        :disabled="running !== null"
        @log="(text: string) => log(text, 'réglages · ')"
        @busy="onCompareBusy"
        @summary="(value: string[]) => (compared = value)"
      />

      <h2 class="part">Essais de reconnaissance</h2>
      <p class="note">
        Touche le bouton de chaque étape, puis dis le mot affiché. Un essai est réussi quand chaque
        écoute reçoit du texte. Les deux derniers servent à comparer.
      </p>
      <p class="note">
        Ces essais passent par ton navigateur, quel que soit ton réglage, sauf celui du serveur.
        {{ voiceDestination('browser') }}
      </p>

      <BpCard
        v-for="(essay, i) in ESSAYS"
        tone="outline"
        :key="essay.id"
        class="essay"
        :data-essay="essay.id"
      >
        <h2>
          {{ ICONS[verdict(essay)] }} {{ i + 1 }}. {{ essay.title }}
          <span v-if="essay.extra" class="extra">pour comparer</span>
        </h2>
        <p class="detail">{{ essay.detail }}</p>
        <p v-if="stepHint(essay)" class="hint" lang="en">{{ stepHint(essay) }}</p>
        <div class="actions">
          <BpButton
            v-if="running === essay.id && serverStep(essay)"
            variant="sun"
            @click="finishListening"
          >
            Envoyer
          </BpButton>
          <BpButton
            v-if="running === essay.id"
            :variant="serverStep(essay) ? 'ghost' : 'sun'"
            @click="onStop"
          >
            Arrêter
          </BpButton>
          <BpButton
            v-else
            :disabled="running !== null || comparing || !essay.steps[outcomes[essay.id]!.length]"
            @click="onStep(essay)"
          >
            {{ stepLabel(essay) }}
          </BpButton>
          <BpButton
            variant="ghost"
            :disabled="running !== null || outcomes[essay.id]!.length === 0"
            @click="restart(essay)"
          >
            Recommencer
          </BpButton>
        </div>
      </BpCard>

      <div class="journal-head">
        <h2>Journal</h2>
        <BpButton variant="ghost" @click="copyJournal">Copier le journal</BpButton>
      </div>
      <pre class="journal" aria-live="polite">{{ lines.join('\n') }}</pre>
    </div>
  </div>
</template>

<style scoped>
.body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 4px var(--gutter) 32px;
}

.summary {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-weight: 700;
  font-size: var(--text-16);
}

.tracks,
.note,
.detail {
  color: var(--muted);
  font-size: var(--text-15);
}

.tracks {
  margin-top: 8px;
}

.essay h2 {
  font-size: var(--text-20);
  line-height: 1.2;
}

.part {
  font-size: var(--text-22);
}

.extra {
  display: inline-block;
  margin-left: 6px;
  padding: 2px 8px;
  border-radius: var(--r-pill);
  background: var(--sunk);
  color: var(--muted);
  font-size: var(--text-13);
  font-weight: 700;
  vertical-align: middle;
}

.hint {
  margin-top: 6px;
  font-family: var(--f-display);
  font-size: var(--text-22);
  font-weight: 800;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 10px;
}

.journal-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.journal-head h2 {
  font-size: var(--text-22);
}

.journal {
  margin: 0;
  padding: 12px;
  border-radius: var(--r-m);
  background: var(--sunk);
  font-size: var(--text-12);
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
  user-select: text;
}
</style>
