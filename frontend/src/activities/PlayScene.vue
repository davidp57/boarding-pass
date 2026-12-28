<script setup lang="ts">
// Joue la scène (BIZ-004). L'app lit le rôle de l'autre personnage, l'apprenant dit sa
// réplique, le micro valide (ou « Je l'ai dit ») et la scène continue d'elle-même : entre deux
// répliques, seul le bouton micro demande un geste. Le parcours suit `core/scene.ts`, y compris
// les embranchements : sur une ligne à `choices`, l'apprenant touche la réplique choisie, puis la dit.
// Fin : `scene_played`.
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'

import { announce } from '@/components/ui/announcer'
import BpButton from '@/components/ui/BpButton.vue'
import BpIcon from '@/components/ui/BpIcon.vue'
import { MicButton, SpeakButton, useAudioNotice, useSilentMode } from '@/components/voice'
import type { MatchResult } from '@/core/match'
import {
  advance,
  currentChoices,
  currentLine,
  isFinished,
  learnerRole,
  startScene,
  type SceneState,
} from '@/core/scene'
import { speak, stopSpeaking } from '@/services/voice/tts'
import { useProfileStore } from '@/stores/profile'
import type { Choice, Dialogue, Line } from '@/types/generated/theme'
import type { Theme } from '@/core/levels'

import { AFTER_SUCCESS_MS } from './constants'
import MarkedText from './MarkedText.vue'
import { useActivity, type ActivityResult } from './shared'
import { plain, segments } from './text'
import { useFollowBottom } from './useFollowBottom'

const props = defineProps<{ theme: Theme; dialogue: Dialogue }>()
const emit = defineEmits<{ progress: [current: number, total: number]; done: [ActivityResult] }>()

const { fr, record, cheer, finale } = useActivity()
const profile = useProfileStore()
const notice = useAudioNotice()
const silent = useSilentMode()

interface Spoken {
  id: string
  role: string
  en: string
  fr: string
}

const learner = learnerRole(props.dialogue)
const rolesById = new Map(props.dialogue.roles.map((role) => [role.id, role]))
const total = props.dialogue.lines.filter((line) => line.role === learner).length || 1

const scene = shallowRef<SceneState>(startScene(props.dialogue))
const phase = ref<'intro' | 'playing' | 'ended'>('intro')
const history = ref<Spoken[]>([])
/** Réplique que l'apprenant doit dire maintenant (sa ligne, ou le choix qu'il a fait). */
const toSay = ref<Spoken | null>(null)
const choices = ref<Choice[]>([])
const said = ref(false)
const missing = ref<readonly number[]>([])
let learnerDone = 0
// Chaque lancement de la boucle a son numéro : un démontage ou une relance invalide l'ancien
let run = 0

const expected = computed(() => (toSay.value ? plain(toSay.value.en) : ''))

function speakerName(role: string): string {
  return role === learner ? 'Toi' : (rolesById.get(role)?.name ?? role)
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Lit la réplique ; sans synthèse, laisse le temps de la lire à l'écran. */
async function voice(text: string): Promise<void> {
  try {
    await speak(text, {
      accent: profile.profile?.voice ?? 'en-US',
      speed: profile.profile?.slowSpeech ? 'slow' : 'normal',
    })
  } catch (error) {
    notice.tellOnce(error)
    // Personne ne la lit : au lecteur d'écran de la dire
    announce({ en: text })
    await wait(1200 + text.length * 40)
  }
}

const { follow: scrollDown } = useFollowBottom()

/** Les répliques de l'autre sont lues par l'app : seul le tour de l'apprenant s'annonce. */
function announceTurn(line: Spoken): void {
  announce(['À toi :', { en: plain(line.en) }, fr(line.fr)])
}

function toSpoken(line: Line | Choice, role: string, id: string): Spoken {
  return { id, role, en: line.en, fr: line.fr }
}

/** Fait avancer la scène jusqu'à la prochaine réplique de l'apprenant, ou jusqu'à la fin. */
async function play(mine: number): Promise<void> {
  while (mine === run) {
    const line = currentLine(props.dialogue, scene.value)
    if (!line) {
      await end()
      return
    }
    if (line.role === learner) {
      toSay.value = toSpoken(line, learner, line.id)
      announceTurn(toSay.value)
      said.value = false
      await scrollDown()
      return
    }
    history.value = [...history.value, toSpoken(line, line.role, line.id)]
    await scrollDown()
    await voice(plain(line.en))
    if (mine !== run) return
    const offered = currentChoices(props.dialogue, scene.value)
    if (offered.length > 0) {
      choices.value = offered
      announce('Choisis ta réplique.')
      await scrollDown()
      return
    }
    scene.value = advance(props.dialogue, scene.value)
  }
}

function start(): void {
  phase.value = 'playing'
  void play(++run)
}

/** Choix d'une réplique sur un embranchement : l'apprenant la dit ensuite. */
function choose(index: number): void {
  const choice = choices.value[index]!
  const line = currentLine(props.dialogue, scene.value)!
  toSay.value = toSpoken(choice, learner, `${line.id}/${index}`)
  announceTurn(toSay.value)
  pendingChoice = index
  choices.value = []
  said.value = false
  // Le geste vient de l'apprenant : la réplique à dire s'affiche, même s'il était remonté
  void scrollDown({ force: true })
}
let pendingChoice: number | undefined

async function success(): Promise<void> {
  if (said.value || !toSay.value) return
  said.value = true
  cheer()
  const mine = run
  await wait(AFTER_SUCCESS_MS)
  if (mine !== run || !toSay.value) return
  history.value = [...history.value, toSay.value]
  toSay.value = null
  learnerDone += 1
  emit('progress', Math.min(learnerDone + 1, total), total)
  scene.value = advance(props.dialogue, scene.value, pendingChoice)
  pendingChoice = undefined
  void play(mine)
}

function onResult(result: MatchResult): void {
  if (result.ok) void success()
}

async function end(): Promise<void> {
  if (phase.value === 'ended' || !isFinished(scene.value)) return
  phase.value = 'ended'
  await record('scene_played', { themeId: props.theme.id, dialogueId: props.dialogue.id })
  finale()
  emit('done', { summary: `Scène « ${props.dialogue.title} » jouée` })
}

emit('progress', 1, total)

onBeforeUnmount(() => {
  run += 1
  stopSpeaking()
})
</script>

<template>
  <div class="scene">
    <p class="set">
      <BpIcon name="globe" :size="22" />
      <span
        ><b>{{ dialogue.title }}</b> · {{ dialogue.setting }}</span
      >
    </p>

    <div v-if="phase === 'intro'" class="intro">
      <p>
        L'app joue
        {{
          dialogue.roles
            .filter((r) => r.id !== learner)
            .map((r) => r.name)
            .join(', ')
        }}.
        {{
          silent
            ? 'Toi, tu te dis tes répliques dans ta tête, puis tu touches « Je l’ai dit ».'
            : 'Toi, tu dis tes répliques au micro : la scène continue toute seule.'
        }}
      </p>
      <div class="thumb-foot">
        <BpButton @click="start">Jouer la scène</BpButton>
      </div>
    </div>

    <template v-else>
      <ol class="thread">
        <li
          v-for="line in history"
          :key="line.id"
          :class="['bubble', line.role === learner ? 'me done' : 'them']"
        >
          <small>{{ speakerName(line.role) }}</small>
          <p lang="en">{{ plain(line.en) }}</p>
          <em>{{ fr(line.fr) }}</em>
          <SpeakButton
            v-if="line.role !== learner"
            class="replay"
            :text="plain(line.en)"
            variant="pill"
            label="Réécouter"
          />
        </li>
        <li v-if="toSay" :key="toSay.id" class="bubble me now">
          <small>À toi</small>
          <p lang="en">
            <MarkedText
              :parts="segments(toSay.en).map(({ text, gap }) => ({ text, strong: gap }))"
              :missing="missing"
            />
          </p>
          <em>{{ fr(toSay.fr) }}</em>
        </li>
      </ol>

      <ul v-if="choices.length > 0" class="choices" aria-label="Choisis ta réplique">
        <li v-for="(choice, n) in choices" :key="n">
          <button type="button" class="choice" @click="choose(n)">
            <b lang="en">{{ plain(choice.en) }}</b>
            <span>{{ fr(choice.fr) }}</span>
          </button>
        </li>
      </ul>

      <div v-if="toSay" class="say thumb-foot thumb-foot--tall">
        <MicButton
          v-model:missing="missing"
          :expected="expected"
          @result="onResult"
          @said="success"
        />
      </div>
      <p v-else-if="phase === 'playing' && choices.length === 0" class="wait">
        <span class="dots" aria-hidden="true"><i /><i /><i /></span>
        {{ speakerName(currentLine(dialogue, scene)?.role ?? '') }} parle…
      </p>
    </template>
  </div>
</template>

<style scoped>
.scene {
  display: flex;
  flex-direction: column;
  gap: 14px;
  flex: 1;
}

.set {
  display: flex;
  gap: 10px;
  align-items: center;
  color: var(--muted);
  font-weight: 600;
  font-size: var(--text-14);
}

.set b {
  color: var(--ink);
}

.intro {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
  font-size: var(--text-17);
}

.thread {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.bubble {
  border-radius: var(--r-m);
  padding: 14px 16px;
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
  font-size: var(--text-19);
  font-weight: 700;
  line-height: 1.35;
}

.bubble em {
  display: block;
  font-style: normal;
  color: var(--muted);
  font-size: var(--text-15);
  margin-top: 4px;
}

.them {
  background: var(--sunk);
  border-bottom-left-radius: 4px;
}

.them small {
  color: var(--visa);
}

.replay {
  margin-top: 8px;
  background: var(--surface);
}

.me {
  align-self: flex-end;
  background: var(--me-bubble);
  border: 2px dashed var(--tangerine);
  border-bottom-right-radius: 4px;
}

.me small {
  color: var(--me-ink);
}

.me.done {
  border-style: solid;
  border-color: var(--ok);
}

.me :deep(mark) {
  --missing-ink: currentColor;
  background: var(--sun);
  color: var(--on-bright);
  border-radius: 6px;
  padding: 0 4px;
}

.choices {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 10px;
}

.choice {
  width: 100%;
  min-height: 60px;
  border-radius: var(--r-m);
  border: 2px solid var(--tangerine);
  background: var(--surface);
  color: var(--ink);
  padding: 10px 14px;
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.choice b {
  font-size: var(--text-17);
}

.choice span {
  color: var(--muted);
  font-size: var(--text-14);
}

.say {
  margin-top: auto;
}

.wait {
  margin-top: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 104px;
  color: var(--muted);
  font-weight: 700;
}

.dots {
  display: inline-flex;
  gap: 4px;
}

.dots i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--visa);
  animation: blink 1.2s infinite;
}

.dots i:nth-child(2) {
  animation-delay: 0.2s;
}

.dots i:nth-child(3) {
  animation-delay: 0.4s;
}

@keyframes arrive {
  from {
    transform: translateY(10px);
    opacity: 0;
  }
}

@keyframes blink {
  50% {
    opacity: 0.25;
  }
}
</style>
