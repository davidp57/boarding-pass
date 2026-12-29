<script setup lang="ts">
// Dialogue à trous (BIZ-004). La scène s'affiche avec ses trous et une banque de mots tirée des
// trous eux-mêmes. Toucher un mot de la banque remplit le premier trou libre ; toucher un trou
// rempli le vide et rend le mot à la banque. « Vérifier » colore les trous justes et faux.
// Traduction masquée par défaut, affichable ligne par ligne.
// « Je donne ma langue au chat » remplit les trous qui restent et montre les traductions : rien ne
// s'enregistre, le dialogue reste à faire.
// Un dialogue juste produit `dialogue_completed` ; l'apprenant relit ensuite ses répliques à
// voix haute, une par une, et l'activité se termine.
import { computed, nextTick, reactive, ref } from 'vue'

import { announce } from '@/components/ui/announcer'
import BpButton from '@/components/ui/BpButton.vue'
import { MicButton, SpeakButton, useSilentMode } from '@/components/voice'
import type { MatchResult } from '@/core/match'
import { learnerRole } from '@/core/scene'
import { prefersReducedMotion } from '@/design/motion'
import type { Dialogue, Line } from '@/types/generated/theme'
import type { Theme } from '@/core/levels'

import GiveUpButton from './GiveUpButton.vue'
import MarkedText from './MarkedText.vue'
import { useActivity, type ActivityResult } from './shared'
import { freshSeed, plain, segments, shuffled } from './text'

const props = withDefaults(
  defineProps<{
    theme: Theme
    dialogue: Dialogue
    /** Graine du mélange de la banque (tests) ; par défaut, un tirage neuf. */
    seed?: string
  }>(),
  { seed: undefined },
)

const emit = defineEmits<{ progress: [current: number, total: number]; done: [ActivityResult] }>()

const { fr, record, cheer, finale, sounds } = useActivity()
const silent = useSilentMode()

const learner = learnerRole(props.dialogue)
const rolesById = new Map(props.dialogue.roles.map((role) => [role.id, role]))
const lines = props.dialogue.lines
/** Répliques découpées ; chaque trou porte sa clé `ligne:rang`. */
const view = lines.map((line) => {
  let rank = 0
  const parts = segments(line.en).map((part) =>
    part.gap ? { text: part.text, key: `${line.id}:${rank++}` } : { text: part.text, key: null },
  )
  return { line, parts }
})
/** Trous dans l'ordre de lecture. */
const gaps = view.flatMap(({ parts }) =>
  parts.flatMap((part) => (part.key === null ? [] : [{ key: part.key, text: part.text }])),
)
const gapRank = new Map(gaps.map((gap, n) => [gap.key, n]))
/** Banque : chaque texte de trou une fois, mélangé ; un compteur dit combien il en reste. */
const bank = shuffled([...new Set(gaps.map((gap) => gap.text))], props.seed ?? freshSeed())
const needed = new Map<string, number>()
for (const gap of gaps) needed.set(gap.text, (needed.get(gap.text) ?? 0) + 1)

/** Texte posé dans chaque trou rempli. */
const filled = reactive(new Map<string, string>())
const verdict = reactive(new Map<string, 'ok' | 'bad' | 'given'>())
const translated = reactive(new Set<string>())
const phase = ref<'gaps' | 'read'>('gaps')
/** L'apprenant a demandé les réponses. */
const givenUp = ref(false)
const thread = ref<HTMLElement | null>(null)

/** Exemplaires d'un mot encore dans la banque. */
const remaining = computed(() => {
  const left = new Map(needed)
  for (const text of filled.values()) left.set(text, left.get(text)! - 1)
  return left
})
const complete = computed(() => filled.size === gaps.length)
const learnerLines = lines.filter((line) => line.role === learner)
const readIndex = ref(0)
const readLine = computed(() => learnerLines[readIndex.value]!)
const readDone = ref(false)
const missing = ref<readonly number[]>([])
let ended = false

function speaker(line: Line): string {
  return line.role === learner ? 'Toi' : (rolesById.get(line.role)?.name ?? line.role)
}

async function place(text: string): Promise<void> {
  const free = gaps.find((gap) => !filled.has(gap.key))
  if (!free || (remaining.value.get(text) ?? 0) <= 0) return
  sounds.play('tap')
  filled.set(free.key, text)
  verdict.delete(free.key)
  // Le prochain trou libre peut être caché sous la banque : on l'amène à l'écran
  const next = gaps.find((gap) => !filled.has(gap.key))
  if (!next) return
  await nextTick()
  document
    .querySelector(`[data-gap="${next.key}"]`)
    ?.scrollIntoView?.({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
}

function clearGap(key: string): void {
  if (givenUp.value || !filled.has(key) || verdict.get(key) === 'ok') return
  filled.delete(key)
  verdict.delete(key)
}

function gapLabel(key: string): string {
  const n = gapRank.get(key)!
  const text = filled.get(key)
  if (text === undefined) return `Trou ${n + 1}, vide`
  const state = verdict.get(key)
  if (state === 'ok') return `Trou ${n + 1} : ${text}, juste`
  if (state === 'given') return `Trou ${n + 1} : ${text}, réponse donnée`
  return `Trou ${n + 1} : ${text}${state === 'bad' ? ', faux' : ''}. Touche pour le vider.`
}

async function check(): Promise<void> {
  if (phase.value !== 'gaps' || givenUp.value) return
  let allOk = true
  for (const gap of gaps) {
    const ok = filled.get(gap.key) === gap.text
    verdict.set(gap.key, ok ? 'ok' : 'bad')
    allOk &&= ok
  }
  if (!allOk) {
    sounds.play('retry')
    const wrong = gaps.flatMap((gap, n) => (verdict.get(gap.key) === 'bad' ? [n + 1] : []))
    announce(
      `${wrong.length} ${wrong.length > 1 ? 'trous faux' : 'trou faux'} sur ${gaps.length} : ${wrong.join(', ')}. Touche un trou faux pour le vider.`,
    )
    return
  }
  sounds.play('ok')
  announce(
    `Tout est juste ! Relis tes répliques ${silent.value ? 'dans ta tête' : 'à voix haute'}.`,
  )
  cheer()
  // Phase changée avant l'écriture : un second appui sur « Vérifier » n'enregistre rien
  phase.value = 'read'
  emit('progress', 2, 2)
  await record('dialogue_completed', { themeId: props.theme.id, dialogueId: props.dialogue.id })
}

async function giveUp(): Promise<void> {
  if (phase.value !== 'gaps' || givenUp.value) return
  givenUp.value = true
  for (const gap of gaps) {
    const ok = filled.get(gap.key) === gap.text
    filled.set(gap.key, gap.text)
    verdict.set(gap.key, ok ? 'ok' : 'given')
  }
  for (const line of lines) translated.add(line.id)
  announce('Voici les réponses. Lis le dialogue, puis relis tes répliques.')
  // Le bouton touché disparaît : sans cela, un clavier ou un lecteur d'écran perdrait sa place
  await nextTick()
  thread.value?.focus()
}

function startReading(): void {
  phase.value = 'read'
  emit('progress', 2, 2)
}

function onRead(result: MatchResult | null): void {
  if (result && !result.ok) return
  readDone.value = true
  cheer()
}

function nextRead(): void {
  // Le bouton qui s'efface reste cliquable pendant sa transition : ni réplique sautée, ni fin
  // annoncée deux fois
  if (!readDone.value || ended) return
  if (readIndex.value < learnerLines.length - 1) {
    readIndex.value += 1
    readDone.value = false
    return
  }
  ended = true
  if (givenUp.value) {
    emit('done', {
      summary: `Dialogue « ${props.dialogue.title} » relu`,
      unfinished: 'Tu as demandé les réponses : ce dialogue reste à faire, sans XP cette fois.',
    })
    return
  }
  finale()
  emit('done', { summary: `Dialogue « ${props.dialogue.title} » complété` })
}

emit('progress', 1, 2)
</script>

<template>
  <div class="gaps-activity">
    <p class="set">
      <b>{{ dialogue.title }}</b> · {{ dialogue.setting }}
    </p>

    <template v-if="phase === 'gaps'">
      <ol ref="thread" class="thread" tabindex="-1">
        <li
          v-for="{ line, parts } in view"
          :key="line.id"
          :class="['bubble', line.role === learner ? 'me' : 'them']"
        >
          <small>{{ speaker(line) }}</small>
          <p lang="en">
            <template v-for="(part, n) in parts" :key="n">
              <button
                v-if="part.key !== null"
                type="button"
                class="gap"
                :class="{ filled: filled.has(part.key) }"
                :data-gap="part.key"
                :data-state="verdict.get(part.key)"
                :aria-label="gapLabel(part.key)"
                @click="clearGap(part.key)"
              >
                {{ filled.get(part.key) ?? '' }}
              </button>
              <template v-else>{{ part.text }}</template>
            </template>
          </p>
          <em v-if="translated.has(line.id)">{{ fr(line.fr) }}</em>
          <button
            type="button"
            class="tr"
            :aria-expanded="translated.has(line.id)"
            @click="translated.has(line.id) ? translated.delete(line.id) : translated.add(line.id)"
          >
            {{ translated.has(line.id) ? 'Masquer la traduction' : 'Traduction' }}
          </button>
        </li>
      </ol>

      <div v-if="givenUp" class="dock">
        <p>Voici les réponses. Lis le dialogue, puis relis tes répliques.</p>
        <BpButton @click="startReading">Relire mes répliques</BpButton>
      </div>
      <div v-else class="dock">
        <ul class="bank" aria-label="Banque de mots">
          <template v-for="text in bank" :key="text">
            <li v-if="remaining.get(text)! > 0">
              <button type="button" class="token" lang="en" @click="place(text)">
                {{ text }}
                <span v-if="remaining.get(text)! > 1" class="count"
                  >×{{ remaining.get(text) }}</span
                >
              </button>
            </li>
          </template>
        </ul>
        <BpButton :disabled="!complete" @click="check">Vérifier</BpButton>
        <GiveUpButton @click="giveUp" />
      </div>
    </template>

    <template v-else>
      <p class="kicker">
        {{ givenUp ? '' : 'Tout est juste !' }} Relis tes répliques
        {{ silent ? 'dans ta tête' : 'à voix haute' }} · {{ readIndex + 1 }} sur
        {{ learnerLines.length }}
      </p>
      <div :key="readLine.id" class="bubble me read">
        <small>Toi</small>
        <p lang="en"><MarkedText :parts="[{ text: plain(readLine.en) }]" :missing="missing" /></p>
        <em>{{ fr(readLine.fr) }}</em>
        <SpeakButton :text="plain(readLine.en)" variant="pill" label="Écouter" />
      </div>
      <div class="say thumb-foot thumb-foot--tall">
        <MicButton
          v-model:missing="missing"
          :expected="plain(readLine.en)"
          :next="
            readDone
              ? readIndex < learnerLines.length - 1
                ? 'Réplique suivante'
                : 'Terminer'
              : undefined
          "
          @result="onRead"
          @said="onRead(null)"
          @next="nextRead"
        />
      </div>
    </template>
  </div>
</template>

<style scoped>
.gaps-activity {
  display: flex;
  flex-direction: column;
  gap: 14px;
  flex: 1;
}

.set {
  color: var(--muted);
  font-weight: 600;
  font-size: var(--text-14);
}

.set b,
.kicker {
  color: var(--ink);
}

.kicker {
  font-weight: 700;
  font-size: var(--text-15);
}

.thread {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.bubble {
  border-radius: var(--r-m);
  padding: 12px 14px;
  max-width: 88%;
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
  line-height: 1.6;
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

.me {
  align-self: flex-end;
  background: var(--me-bubble);
  border: 2px dashed var(--tangerine);
  border-bottom-right-radius: 4px;
}

.me small {
  color: var(--me-ink);
}

.tr {
  border: 0;
  background: none;
  padding: 0;
  min-height: 32px;
  font-size: var(--text-13);
  font-weight: 700;
  color: var(--muted);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.gap {
  display: inline-block;
  min-width: 72px;
  min-height: calc(1em * 16 / 9);
  margin: 0 2px;
  padding: 0 8px;
  vertical-align: middle;
  border: 0;
  border-bottom: 3px solid var(--tangerine);
  border-radius: 6px 6px 0 0;
  background: var(--surface);
  color: var(--ink);
  font: inherit;
  /* 32 px pour un texte de 18 px */
  line-height: calc(16 / 9);
}

.gap.filled {
  background: var(--sun);
  color: var(--on-bright);
  border-radius: 6px;
  border-bottom-color: var(--sun-deep);
}

.gap[data-state='ok'] {
  background: var(--ok);
  color: var(--on-state);
  border-bottom-color: var(--ok-deep);
  animation: pop var(--t-mid) var(--ease-bounce);
}

.gap[data-state='given'] {
  background: var(--sunk);
  color: var(--ink);
  border-bottom-color: var(--muted);
}

.gap[data-state='bad'] {
  background: var(--bad);
  color: var(--on-state);
  border-bottom-color: var(--bad-deep);
  animation: shake var(--t-mid) var(--ease-out);
}

.dock {
  position: sticky;
  /* Ne colle plus à grand texte, comme `.thumb-foot--tall` (base.css) */
  bottom: min(0px, (22px - var(--text-unit)) * 1000);
  margin: auto calc(-1 * var(--gutter)) 0;
  padding: 12px var(--gutter) calc(12px + env(safe-area-inset-bottom));
  background: var(--bg);
  border-top: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.bank {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.token {
  min-height: var(--tap);
  padding: 0 14px;
  border-radius: var(--r-pill);
  border: 2px solid var(--line);
  background: var(--surface);
  color: var(--ink);
  font-weight: 700;
  font-size: var(--text-16);
  box-shadow: 0 3px 0 var(--line);
  transition:
    transform var(--t-fast) var(--ease-out),
    opacity var(--t-fast);
}

.token:active:not(:disabled) {
  transform: translateY(3px);
  box-shadow: none;
}

.count {
  margin-inline-start: 4px;
  font-size: var(--text-13);
  color: var(--muted);
}

.read {
  animation: pop var(--t-mid) var(--ease-bounce);
}

.read :deep(.speak--pill) {
  margin-top: 8px;
  background: var(--surface);
}

.say {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

@keyframes pop {
  0% {
    transform: scale(0.92);
  }
}

@keyframes shake {
  25% {
    transform: translateX(-5px);
  }
  75% {
    transform: translateX(5px);
  }
}
</style>
