<script setup lang="ts">
// Activité Mots (BIZ-003) : une carte par mot, anglais et prononciation au recto, français et
// exemple au verso. « Écouter », « Lentement », puis « À toi » ouvre le micro : l'activité se
// joue à l'oral, mot par mot.
// Un mot réussi (micro ou « Je l'ai dit ») produit `word_said`. En révision (`review`), chaque
// mot produit un `word_reviewed`, réussi seulement s'il a été dit sans échec au micro.
import { computed, nextTick, ref } from 'vue'

import BpButton from '@/components/ui/BpButton.vue'
import BpIcon from '@/components/ui/BpIcon.vue'
import { MicButton, SpeakButton } from '@/components/voice'
import { spokenAnswerOk } from '@/core/answers'
import type { MatchResult } from '@/core/match'
import type { Theme, Word } from '@/types/generated/theme'

import { useActivity, type ActivityResult } from './shared'

const props = withDefaults(
  defineProps<{
    theme: Theme
    /** Mots à jouer ; par défaut, les `count` premiers du thème. */
    words?: Word[]
    count?: number
    /** Révision : produit `word_reviewed` au lieu de `word_said`. */
    review?: boolean
  }>(),
  { words: undefined, count: 5, review: false },
)

const emit = defineEmits<{ progress: [current: number, total: number]; done: [ActivityResult] }>()

const { fr, record, cheer, finale } = useActivity()

const list = computed(() => props.words ?? props.theme.words.slice(0, props.count))
const index = ref(0)
const word = computed(() => list.value[index.value]!)
const flipped = ref(false)
const speaking = ref(false)
const said = ref(false)
// Échecs au micro sur le mot en cours : en révision, un échec et le mot n'est pas su
let failures = 0
let saidCount = 0
let ended = false

const kicker = computed(() => {
  const label = props.review ? 'Révision' : props.words ? 'Mot' : 'Mot nouveau'
  return `${label} · ${index.value + 1} sur ${list.value.length} · ${props.theme.title}`
})
const last = computed(() => index.value === list.value.length - 1)

emit('progress', 1, list.value.length)

async function success(selfAssessed: boolean): Promise<void> {
  if (said.value) return
  said.value = true
  saidCount += 1
  cheer()
  const payload = { themeId: props.theme.id, wordId: word.value.id }
  const extra = selfAssessed ? { selfAssessed: true } : {}
  if (props.review)
    await record('word_reviewed', { ...payload, ok: spokenAnswerOk(failures), ...extra })
  else await record('word_said', { ...payload, ok: true, ...extra })
}

function onResult(result: MatchResult): void {
  if (result.ok) void success(false)
  else failures += 1
}

async function next(): Promise<void> {
  // Le bouton qui s'efface reste cliquable pendant sa transition : un double appui ne doit ni
  // sauter un mot ni terminer deux fois
  if (!said.value || ended) return
  if (last.value) {
    ended = true
    finale()
    emit('done', { summary: saidCount > 1 ? `${saidCount} mots dits` : `${saidCount} mot dit` })
    return
  }
  index.value += 1
  flipped.value = false
  speaking.value = false
  said.value = false
  failures = 0
  emit('progress', index.value + 1, list.value.length)
  await nextTick()
  document.querySelector<HTMLElement>('.flip')?.focus()
}
</script>

<template>
  <div class="words">
    <p class="kicker">{{ kicker }}</p>
    <button
      :key="word.id"
      type="button"
      class="flip"
      :aria-pressed="flipped"
      aria-label="Retourner la carte"
      @click="flipped = !flipped"
    >
      <span class="flip-in">
        <span class="face front">
          <span class="tag">Touche pour voir la traduction</span>
          <span class="en" lang="en">{{ word.en }}</span>
          <span class="pron">{{ word.pron }}</span>
          <span class="hint"><BpIcon name="retry" :size="18" />Retourner</span>
        </span>
        <span class="face back">
          <span class="tag">En français</span>
          <span class="fr">{{ fr(word.fr) }}</span>
          <span class="ex">
            <b lang="en">{{ word.example.en }}</b>
            <span>{{ fr(word.example.fr) }}</span>
          </span>
        </span>
      </span>
    </button>

    <div v-if="!speaking" class="actions">
      <SpeakButton :text="word.en" />
      <SpeakButton :text="word.en" speed="slow" />
      <button type="button" class="act-main" @click="speaking = true">
        <BpIcon name="mic" :size="26" />À toi
      </button>
    </div>
    <div v-else class="say">
      <div class="replay">
        <SpeakButton :text="word.en" variant="pill" />
        <SpeakButton :text="word.en" speed="slow" variant="pill" />
      </div>
      <MicButton
        :expected="word.en"
        :idle-help="`Touche le micro et dis « ${word.en} ».`"
        @result="onResult"
        @said="success(true)"
      />
      <Transition name="next">
        <BpButton v-if="said" class="next" @click="next">
          {{ last ? 'Terminer' : 'Mot suivant' }}
        </BpButton>
      </Transition>
    </div>
  </div>
</template>

<style scoped>
.words {
  display: flex;
  flex-direction: column;
  gap: 16px;
  flex: 1;
}

.kicker {
  color: var(--muted);
  font-weight: 700;
  font-size: 14px;
}

.flip {
  perspective: 1200px;
  border: 0;
  background: none;
  padding: 0;
  text-align: left;
  width: 100%;
  color: inherit;
}

.flip-in {
  display: block;
  position: relative;
  height: 340px;
  transform-style: preserve-3d;
  transition: transform var(--t-flip) var(--ease-bounce);
}

.flip[aria-pressed='true'] .flip-in {
  transform: rotateY(180deg);
}

.face {
  position: absolute;
  inset: 0;
  backface-visibility: hidden;
  border-radius: var(--r-l);
  padding: 22px;
  display: flex;
  flex-direction: column;
  box-shadow: var(--shadow-ticket);
  overflow: hidden;
}

.front {
  background: var(--lagoon);
  color: var(--on-lagoon);
}

.back {
  background: var(--surface);
  border: 2px solid var(--line);
  transform: rotateY(180deg);
}

.tag {
  font-weight: 700;
  font-size: 14px;
  opacity: 0.85;
}

.en {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: clamp(40px, 14vw, 68px);
  line-height: 1;
  margin-top: auto;
  overflow-wrap: anywhere;
}

.pron {
  font-size: 22px;
  font-weight: 600;
  margin-top: 6px;
}

.hint {
  margin-top: auto;
  font-size: 14px;
  font-weight: 600;
  display: flex;
  gap: 6px;
  align-items: center;
  opacity: 0.9;
}

.front::after {
  content: '';
  position: absolute;
  right: -40px;
  top: -40px;
  width: 160px;
  height: 160px;
  border-radius: 50%;
  border: 18px solid rgb(255 255 255 / 0.14);
}

.fr {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: clamp(32px, 11vw, 46px);
  line-height: 1.05;
  margin-top: auto;
}

.ex {
  display: block;
  margin-top: auto;
  padding: 14px;
  border-radius: var(--r-m);
  background: var(--sunk);
}

.ex b {
  display: block;
  font-size: 18px;
}

.ex span {
  color: var(--muted);
}

.actions {
  margin-top: auto;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.act-main {
  min-height: 72px;
  border-radius: var(--r-m);
  border: 2px solid var(--tangerine);
  background: var(--tangerine);
  color: var(--on-bright);
  box-shadow: var(--shadow-press);
  font-weight: 700;
  font-size: 15px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
}

.act-main:active {
  transform: translateY(4px);
  box-shadow: 0 1px 0 var(--tangerine-deep);
}

.replay {
  display: flex;
  justify-content: center;
  gap: 8px;
}

.replay :deep(.speak) {
  background: var(--sunk);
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
</style>
