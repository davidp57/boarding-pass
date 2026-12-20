<script setup lang="ts">
// Dialogue à trous (BIZ-004). La scène s'affiche avec ses trous et une banque de mots tirée des
// trous eux-mêmes. Toucher un mot de la banque remplit le premier trou libre ; toucher un trou
// rempli le vide et rend le mot à la banque. « Vérifier » colore les trous justes et faux.
// Traduction masquée par défaut, affichable ligne par ligne.
// Un dialogue juste produit `dialogue_completed` ; l'apprenant relit ensuite ses répliques à
// voix haute, une par une, et l'activité se termine.
import { computed, reactive, ref } from 'vue'

import BpButton from '@/components/ui/BpButton.vue'
import { MicButton, SpeakButton } from '@/components/voice'
import type { MatchResult } from '@/core/match'
import { learnerRole } from '@/core/scene'
import type { Dialogue, Line, Theme } from '@/types/generated/theme'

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

interface Token {
  id: number
  text: string
}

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
const gapText = new Map(gaps.map((gap) => [gap.key, gap.text]))
const tokens: Token[] = shuffled(
  gaps.map((gap, id) => ({ id, text: gap.text })),
  props.seed ?? freshSeed(),
)
const tokenById = new Map(tokens.map((token) => [token.id, token]))

const filled = reactive(new Map<string, number>())
const verdict = reactive(new Map<string, 'ok' | 'bad'>())
const translated = reactive(new Set<string>())
const phase = ref<'gaps' | 'read'>('gaps')

const used = computed(() => new Set(filled.values()))
const complete = computed(() => filled.size === gaps.length)
const learnerLines = lines.filter((line) => line.role === learner)
const readIndex = ref(0)
const readLine = computed(() => learnerLines[readIndex.value]!)
const readDone = ref(false)

function speaker(line: Line): string {
  return line.role === learner ? 'Toi' : (rolesById.get(line.role)?.name ?? line.role)
}

function placeToken(token: Token): void {
  const free = gaps.find((gap) => !filled.has(gap.key))
  if (!free) return
  sounds.play('tap')
  filled.set(free.key, token.id)
  verdict.delete(free.key)
}

function clearGap(key: string): void {
  if (!filled.has(key) || verdict.get(key) === 'ok') return
  filled.delete(key)
  verdict.delete(key)
}

function gapLabel(key: string): string {
  const n = gapRank.get(key)!
  const tokenId = filled.get(key)
  if (tokenId === undefined) return `Trou ${n + 1}, vide`
  const state = verdict.get(key)
  const text = tokenById.get(tokenId)!.text
  if (state === 'ok') return `Trou ${n + 1} : ${text}, juste`
  return `Trou ${n + 1} : ${text}${state === 'bad' ? ', faux' : ''}. Touche pour le vider.`
}

function gapFill(key: string): string {
  const tokenId = filled.get(key)
  return tokenId === undefined ? '' : tokenById.get(tokenId)!.text
}

async function check(): Promise<void> {
  let allOk = true
  for (const gap of gaps) {
    const ok = tokenById.get(filled.get(gap.key)!)?.text === gapText.get(gap.key)
    verdict.set(gap.key, ok ? 'ok' : 'bad')
    allOk &&= ok
  }
  if (!allOk) {
    sounds.play('retry')
    return
  }
  sounds.play('ok')
  cheer()
  await record('dialogue_completed', { themeId: props.theme.id, dialogueId: props.dialogue.id })
  phase.value = 'read'
  emit('progress', 2, 2)
}

function onRead(result: MatchResult | null): void {
  if (result && !result.ok) return
  readDone.value = true
  cheer()
}

function nextRead(): void {
  if (readIndex.value < learnerLines.length - 1) {
    readIndex.value += 1
    readDone.value = false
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
      <ol class="thread">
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
                :data-state="verdict.get(part.key)"
                :aria-label="gapLabel(part.key)"
                @click="clearGap(part.key)"
              >
                {{ gapFill(part.key) }}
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

      <div class="dock">
        <ul class="bank" aria-label="Banque de mots">
          <li v-for="token in tokens" :key="token.id">
            <button
              type="button"
              class="token"
              :disabled="used.has(token.id)"
              lang="en"
              @click="placeToken(token)"
            >
              {{ token.text }}
            </button>
          </li>
        </ul>
        <BpButton :disabled="!complete" @click="check">Vérifier</BpButton>
      </div>
    </template>

    <template v-else>
      <p class="kicker">
        Tout est juste ! Relis tes répliques à voix haute · {{ readIndex + 1 }} sur
        {{ learnerLines.length }}
      </p>
      <div :key="readLine.id" class="bubble me read">
        <small>Toi</small>
        <p lang="en">{{ plain(readLine.en) }}</p>
        <em>{{ fr(readLine.fr) }}</em>
        <SpeakButton :text="plain(readLine.en)" variant="pill" label="Écouter" />
      </div>
      <div class="say">
        <MicButton :expected="plain(readLine.en)" @result="onRead" @said="onRead(null)" />
        <Transition name="next">
          <BpButton v-if="readDone" @click="nextRead">
            {{ readIndex < learnerLines.length - 1 ? 'Réplique suivante' : 'Terminer' }}
          </BpButton>
        </Transition>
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
  font-size: 14px;
}

.set b,
.kicker {
  color: var(--ink);
}

.kicker {
  font-weight: 700;
  font-size: 15px;
}

.thread {
  list-style: none;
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
  font-size: 13px;
  margin-bottom: 2px;
}

.bubble p {
  font-size: 18px;
  font-weight: 700;
  line-height: 1.6;
}

.bubble em {
  display: block;
  font-style: normal;
  color: var(--muted);
  font-size: 15px;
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
  font-size: 13px;
  font-weight: 700;
  color: var(--muted);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.gap {
  display: inline-block;
  min-width: 72px;
  min-height: 32px;
  margin: 0 2px;
  padding: 0 8px;
  vertical-align: middle;
  border: 0;
  border-bottom: 3px solid var(--tangerine);
  border-radius: 6px 6px 0 0;
  background: var(--surface);
  color: var(--ink);
  font: inherit;
  line-height: 32px;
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

.gap[data-state='bad'] {
  background: var(--bad);
  color: var(--on-state);
  border-bottom-color: var(--bad-deep);
  animation: shake var(--t-mid) var(--ease-out);
}

.dock {
  position: sticky;
  bottom: 0;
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
  font-size: 16px;
  box-shadow: 0 3px 0 var(--line);
  transition:
    transform var(--t-fast) var(--ease-out),
    opacity var(--t-fast);
}

.token:active:not(:disabled) {
  transform: translateY(3px);
  box-shadow: none;
}

.token:disabled {
  opacity: 0.3;
  box-shadow: none;
  border-style: dashed;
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

.next-enter-active {
  transition:
    transform var(--t-mid) var(--ease-bounce),
    opacity var(--t-mid);
}

.next-enter-from {
  transform: translateY(12px);
  opacity: 0;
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
