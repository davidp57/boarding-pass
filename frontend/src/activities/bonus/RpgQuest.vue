<script setup lang="ts">
// Dialogue de RPG (BIZ-016). Un personnage parle dans une boîte de dialogue ; sur un
// embranchement, une roue de trois répliques s'affiche et l'apprenant en dit une à voix haute.
// Le micro départage (`pickChoice`) ; en cas de doute, les deux plus proches se proposent au
// toucher. Avec « Je l'ai dit », l'apprenant touche la réplique qu'il a dite.
// Le parcours suit `core/scene.ts` ; chaque branche mène à une fin nommée.
// Fin : `quest_completed` avec la ligne de fin atteinte.
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'

import { announce } from '@/components/ui/announcer'
import BpButton from '@/components/ui/BpButton.vue'
import { MicButton, usePronunciation } from '@/components/voice'
import { pickChoice } from '@/core/bonus'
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
import { stopSpeaking } from '@/services/voice/tts'
import { useGameStore } from '@/stores/game'
import type { Choice, Dialogue, Line } from '@/types/generated/theme'
import type { Theme } from '@/core/levels'

import { AFTER_SUCCESS_MS } from '../constants'
import MarkedText from '../MarkedText.vue'
import { useActivity, type ActivityResult } from '../shared'
import { plain } from '../text'
import { useLineVoice, wait } from './voice'

const props = defineProps<{ theme: Theme; dialogue: Dialogue }>()
// Seuil de l'exigence de prononciation : la réplique choisie doit l'atteindre
const { threshold } = usePronunciation()
const emit = defineEmits<{ progress: [current: number, total: number]; done: [ActivityResult] }>()

const { fr, record, cheer, finale } = useActivity()
const { voice } = useLineVoice()
const game = useGameStore()

const learner = learnerRole(props.dialogue)
const rolesById = new Map(props.dialogue.roles.map((role) => [role.id, role]))
const endings = props.dialogue.lines.filter((line) => line.ending)
const total = props.dialogue.lines.filter((line) => line.choices?.length).length || 1
const questKey = `${props.theme.id}/${props.dialogue.id}`

/** Fins déjà découvertes, d'après le journal. */
const found = computed(() => game.state?.bonus.questEndings[questKey] ?? [])

const scene = shallowRef<SceneState>(startScene(props.dialogue))
const phase = ref<'intro' | 'playing' | 'ending'>('intro')
/** Réplique du personnage affichée dans la boîte de dialogue. */
const npc = ref<Line | null>(null)
/** Dernière réplique dite par l'apprenant, rappelée au-dessus de la boîte. */
const lastSaid = ref<string | null>(null)
const speaking = ref(false)
const choices = ref<Choice[]>([])
/** Réplique de l'apprenant hors roue, à dire telle quelle. */
const toSay = ref<Line | null>(null)
const missing = ref<readonly number[]>([])
/** Deux répliques proches : l'apprenant touche celle qu'il a dite. */
const doubt = ref<[number, number] | null>(null)
/** Repli « Je l'ai dit » : la roue se touche. */
const touch = ref(false)
const committed = ref(false)
const ending = ref<{ line: Line; isNew: boolean } | null>(null)
let made = 0
// Choix retenu par le juge à la dernière écoute
let pendingPick: ScoredPick | null = null
let run = 0

type ScoredPick =
  | { kind: 'picked'; index: number }
  | { kind: 'doubt'; candidates: [number, number] }

function speakerName(role: string): string {
  return rolesById.get(role)?.name ?? role
}

/** Initiale du personnage, gravée dans son médaillon. */
const sigil = computed(() =>
  speakerName(npc.value?.role ?? '')
    .charAt(0)
    .toUpperCase(),
)

const wheelKey = computed(() => choices.value.map((c) => c.en).join(' | '))

/** Juge du micro sur la roue : la réplique la plus proche, ou un doute entre deux (`pickChoice`). */
function judge(alternatives: string[]): MatchResult {
  const { pick, scores, lacking } = pickChoice(choices.value, alternatives, threshold.value)
  pendingPick = pick.kind === 'none' ? null : pick
  return { ok: pick.kind !== 'none', score: Math.max(0, ...scores), missing: [], lacking }
}

/** Fait parler le personnage jusqu'au prochain tour de l'apprenant, ou jusqu'à une fin. */
async function play(mine: number): Promise<void> {
  while (mine === run) {
    const line = currentLine(props.dialogue, scene.value)
    if (!line) return
    if (line.role === learner) {
      toSay.value = line
      announce(['À toi :', { en: plain(line.en) }, fr(line.fr)])
      return
    }
    npc.value = line
    speaking.value = true
    await voice(plain(line.en))
    if (mine !== run) return
    speaking.value = false
    const offered = currentChoices(props.dialogue, scene.value)
    if (offered.length > 0) {
      choices.value = offered
      committed.value = false
      touch.value = false
      doubt.value = null
      announce('À toi : dis une des répliques proposées.')
      return
    }
    const next = advance(props.dialogue, scene.value)
    if (isFinished(next)) {
      scene.value = next
      await finish(line)
      return
    }
    scene.value = next
  }
}

function start(): void {
  phase.value = 'playing'
  void play(++run)
}

/** L'apprenant a dit la réplique `index` de la roue (ou sa réplique imposée, sans index). */
async function commit(index?: number): Promise<void> {
  if (committed.value) return
  committed.value = true
  const said = index === undefined ? toSay.value : choices.value[index]
  lastSaid.value = said ? plain(said.en) : null
  if (index !== undefined) {
    made += 1
    emit('progress', Math.min(made + 1, total), total)
  }
  cheer()
  const mine = run
  await wait(AFTER_SUCCESS_MS)
  if (mine !== run) return
  scene.value = advance(props.dialogue, scene.value, index)
  choices.value = []
  toSay.value = null
  doubt.value = null
  touch.value = false
  committed.value = false
  void play(mine)
}

function onWheelResult(result: MatchResult): void {
  const pick = pendingPick
  if (!result.ok || !pick) return
  if (pick.kind === 'picked') void commit(pick.index)
  else {
    doubt.value = pick.candidates
    announce('Tu as dit laquelle ? Touche ta réplique.')
  }
}

/** Sans micro, « Je l'ai dit » ne suffit pas : il faut savoir quelle réplique a été dite. */
function chooseByTouch(): void {
  touch.value = true
  announce('Touche la réplique que tu as dite.')
}

function touchSpoke(index: number): void {
  announce("C'est noté.")
  void commit(index)
}

function onLineResult(result: MatchResult): void {
  if (result.ok) void commit()
}

async function finish(line: Line): Promise<void> {
  if (phase.value === 'ending') return
  const isNew = !found.value.includes(line.id)
  ending.value = { line, isNew }
  phase.value = 'ending'
  announce(`${isNew ? 'Nouvelle fin découverte' : 'Fin déjà connue'} : ${line.ending ?? ''}`)
  await record('quest_completed', {
    themeId: props.theme.id,
    dialogueId: props.dialogue.id,
    endingId: line.id,
  })
  finale()
}

const foundCount = computed(() => {
  const ids = new Set(found.value)
  if (ending.value) ids.add(ending.value.line.id)
  return endings.filter((line) => ids.has(line.id)).length
})

function close(): void {
  const name = ending.value?.line.ending ?? ''
  emit('done', {
    summary: `${ending.value?.isNew ? 'Nouvelle fin' : 'Fin'} : ${name} (${foundCount.value}/${endings.length} fins)`,
  })
}

emit('progress', 1, total)

onBeforeUnmount(() => {
  run += 1
  stopSpeaking()
})
</script>

<template>
  <div class="quest">
    <div v-if="phase === 'intro'" class="intro">
      <p class="kicker">Quête</p>
      <h2 class="title">{{ dialogue.title }}</h2>
      <p class="setting">{{ dialogue.setting }}</p>
      <p>
        Le personnage te parle. Pour répondre, dis une des trois répliques de la roue : l'histoire
        prend la direction que tu choisis.
      </p>
      <div class="tally">
        <p>
          <b>{{ found.length }}/{{ endings.length }}</b> fins découvertes
        </p>
        <ul v-if="found.length">
          <li v-for="line in endings.filter((l) => found.includes(l.id))" :key="line.id">
            {{ line.ending }}
          </li>
        </ul>
      </div>
      <div class="thumb-foot">
        <BpButton @click="start">Commencer la quête</BpButton>
      </div>
    </div>

    <section v-else-if="phase === 'ending' && ending" class="ending" aria-labelledby="h-ending">
      <p class="kicker">{{ ending.isNew ? 'Nouvelle fin découverte' : 'Fin déjà connue' }}</p>
      <h2 id="h-ending" class="ending-name">{{ ending.line.ending }}</h2>
      <p class="ending-line">
        <b>{{ speakerName(ending.line.role) }}</b>
        <span lang="en">{{ plain(ending.line.en) }}</span>
        <small>{{ fr(ending.line.fr) }}</small>
      </p>
      <ol class="pips" :aria-label="`${foundCount} fins découvertes sur ${endings.length}`">
        <li
          v-for="line in endings"
          :key="line.id"
          :class="{ on: found.includes(line.id) || line.id === ending.line.id }"
        />
      </ol>
      <p class="count">{{ foundCount }}/{{ endings.length }} fins découvertes</p>
      <div class="thumb-foot">
        <BpButton @click="close">Terminer la quête</BpButton>
      </div>
    </section>

    <template v-else>
      <p v-if="lastSaid" class="echo">
        <b>Toi :</b> <span lang="en">{{ lastSaid }}</span>
      </p>

      <section v-if="npc" class="box">
        <span class="sigil" aria-hidden="true"
          ><span>{{ sigil }}</span></span
        >
        <p class="who">{{ speakerName(npc.role) }}</p>
        <p class="npc-line" lang="en">{{ plain(npc.en) }}</p>
        <p class="fr">{{ fr(npc.fr) }}</p>
        <span v-if="speaking" class="dots" aria-hidden="true"><i /><i /><i /></span>
      </section>

      <div v-if="choices.length" class="wheel-zone">
        <p class="ask">
          {{
            doubt
              ? 'Tu as dit laquelle ?'
              : touch
                ? 'Touche la réplique que tu as dite.'
                : 'Dis une réplique à voix haute.'
          }}
        </p>
        <ol class="wheel" :class="{ open: touch || doubt }">
          <li v-for="(choice, n) in choices" :key="n" :class="{ dim: doubt && !doubt.includes(n) }">
            <button
              v-if="touch || (doubt && doubt.includes(n))"
              type="button"
              class="spoke"
              :disabled="committed"
              @click="touchSpoke(n)"
            >
              <b lang="en">{{ plain(choice.en) }}</b>
              <span>{{ fr(choice.fr) }}</span>
            </button>
            <div v-else class="spoke">
              <b lang="en">{{ plain(choice.en) }}</b>
              <span>{{ fr(choice.fr) }}</span>
            </div>
          </li>
        </ol>
        <div v-if="doubt" class="doubt-actions">
          <button type="button" class="again" @click="doubt = null">
            Aucune des deux : je redis
          </button>
        </div>
        <div v-else-if="!touch" class="say thumb-foot thumb-foot--tall">
          <MicButton
            :expected="wheelKey"
            :judge="judge"
            idle-help="Garde le doigt sur le micro et dis la réplique que tu choisis."
            success-help="Réplique choisie."
            @result="onWheelResult"
            @said="chooseByTouch"
          />
        </div>
      </div>

      <div v-else-if="toSay" class="say thumb-foot thumb-foot--tall">
        <p class="to-say" lang="en">
          <MarkedText :parts="[{ text: plain(toSay.en) }]" :missing="missing" />
        </p>
        <MicButton
          v-model:missing="missing"
          :expected="plain(toSay.en)"
          @result="onLineResult"
          @said="commit()"
        />
      </div>
    </template>
  </div>
</template>

<style scoped>
.quest {
  display: flex;
  flex-direction: column;
  gap: 14px;
  flex: 1;
}

.intro {
  display: flex;
  flex-direction: column;
  gap: 12px;
  font-size: var(--text-17);
  flex: 1;
}

.intro > :last-child {
  margin-top: auto;
}

.kicker {
  font-family: var(--f-display);
  font-weight: 700;
  font-size: var(--text-20);
  color: var(--visa);
}

.title {
  font-size: var(--text-44);
  line-height: 0.95;
}

.setting {
  color: var(--muted);
  font-weight: 600;
}

.tally {
  border: 2px solid var(--line);
  border-radius: var(--r-m);
  padding: 12px 14px;
}

.tally b {
  font-family: var(--f-display);
  font-size: var(--text-26);
  color: var(--visa);
}

.tally ul {
  margin: 6px 0 0;
  padding-left: 18px;
  color: var(--muted);
  font-size: var(--text-15);
}

.echo {
  align-self: flex-end;
  max-width: 88%;
  background: var(--me-bubble);
  border-radius: var(--r-m);
  border-bottom-right-radius: 4px;
  padding: 8px 12px;
  font-weight: 700;
}

.echo b {
  color: var(--me-ink);
}

/* Boîte de dialogue du personnage : le noir du jeu, en clair comme en sombre */
.box {
  position: relative;
  background: var(--board);
  color: var(--board-text);
  border-radius: var(--r-m);
  border: 3px solid var(--board-line);
  box-shadow: inset 0 0 0 2px var(--board);
  outline: 2px solid var(--sun-deep);
  outline-offset: -8px;
  padding: 34px 20px 20px;
  margin-top: 30px;
  animation: rise var(--t-mid) var(--ease-out);
}

.sigil {
  position: absolute;
  top: -30px;
  left: 18px;
  width: 60px;
  height: 60px;
  display: grid;
  place-items: center;
  background: var(--board);
  color: var(--sun);
  border: 3px solid var(--sun);
  border-radius: 14px;
  transform: rotate(45deg);
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-30);
}

.sigil > span {
  transform: rotate(-45deg);
}

.who {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-22);
  color: var(--sun);
  margin-left: 64px;
  margin-top: -26px;
}

.npc-line {
  font-size: var(--text-21);
  font-weight: 700;
  line-height: 1.35;
  margin-top: 14px;
}

.box .fr {
  color: var(--board-muted);
  font-size: var(--text-15);
  margin-top: 6px;
}

.box .dots {
  position: absolute;
  right: 18px;
  bottom: 12px;
}

.wheel-zone {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ask {
  font-weight: 700;
  color: var(--muted);
}

/* La roue : trois rayons posés sur un arc, celui du milieu plus en avant */
.wheel {
  list-style: none;
  margin: 0;
  padding: 0 0 0 4px;
  position: relative;
  display: grid;
  gap: 10px;
}

.wheel::before {
  content: '';
  position: absolute;
  left: -168px;
  top: 50%;
  width: 200px;
  height: 200px;
  margin-top: -100px;
  border-radius: 50%;
  border: 3px solid var(--visa);
  opacity: 0.5;
}

.wheel li {
  position: relative;
  margin-left: 18px;
  transition: opacity var(--t-fast);
}

.wheel li:nth-child(2) {
  margin-left: 34px;
}

.wheel li::before {
  content: '';
  position: absolute;
  left: -18px;
  top: 50%;
  width: 12px;
  height: 12px;
  margin-top: -6px;
  border-radius: 50%;
  background: var(--visa);
}

.wheel li:nth-child(2)::before {
  left: -34px;
}

.wheel li.dim {
  opacity: 0.35;
}

.spoke {
  width: 100%;
  min-height: 58px;
  border-radius: var(--r-m);
  border: 2px solid var(--visa);
  background: var(--surface);
  color: var(--ink);
  padding: 9px 14px;
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

button.spoke {
  border-width: 3px;
  box-shadow: 0 4px 0 var(--visa);
}

button.spoke:active:not(:disabled) {
  transform: translateY(3px);
  box-shadow: 0 1px 0 var(--visa);
}

.spoke b {
  font-size: var(--text-17);
}

.spoke span {
  color: var(--muted);
  font-size: var(--text-14);
}

.doubt-actions {
  display: flex;
  justify-content: center;
}

.again {
  border: 0;
  background: none;
  min-height: var(--tap);
  padding: 0 12px;
  font-weight: 700;
  color: var(--lagoon);
  text-decoration: underline;
  text-underline-offset: 4px;
}

.say {
  margin-top: auto;
}

.wheel-zone .say {
  margin-top: 0;
}

.to-say {
  font-size: var(--text-20);
  font-weight: 800;
  text-align: center;
  padding-top: 14px;
}

.ending {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 12px;
  background: var(--board);
  color: var(--board-text);
  margin: -4px calc(-1 * var(--gutter)) -20px;
  padding: 28px var(--gutter) 24px;
  text-align: center;
  animation: rise var(--t-slow) var(--ease-out);
}

.ending .kicker {
  color: var(--sun);
}

.ending-name {
  font-size: var(--text-42);
  line-height: 1;
  color: var(--board-text);
  text-wrap: balance;
}

.ending-line {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: var(--text-17);
  font-weight: 700;
}

.ending-line b {
  color: var(--sun);
  font-family: var(--f-display);
  font-size: var(--text-20);
}

.ending-line small {
  color: var(--board-muted);
  font-weight: 500;
  font-size: var(--text-15);
}

.pips {
  list-style: none;
  margin: 10px 0 0;
  padding: 0;
  display: flex;
  justify-content: center;
  gap: 12px;
}

.pips li {
  width: 18px;
  height: 18px;
  transform: rotate(45deg);
  border: 2px solid var(--sun);
  border-radius: 4px;
}

.pips li.on {
  background: var(--sun);
}

.count {
  color: var(--board-muted);
  font-weight: 700;
}

.ending > :last-child {
  margin-top: auto;
}

.dots {
  display: inline-flex;
  gap: 4px;
}

.dots i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--sun);
  animation: blink 1.2s infinite;
}

.dots i:nth-child(2) {
  animation-delay: 0.2s;
}

.dots i:nth-child(3) {
  animation-delay: 0.4s;
}

@keyframes rise {
  from {
    transform: translateY(14px);
    opacity: 0;
  }
}

@keyframes blink {
  50% {
    opacity: 0.25;
  }
}
</style>
