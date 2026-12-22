<script setup lang="ts">
// Activité Mots (BIZ-003) : une carte par mot, anglais et prononciation au recto, français et
// exemple au verso. Sous la carte, « Écouter », « Lentement » et le micro, prêt à être maintenu :
// l'activité se joue à l'oral, mot par mot. Le micro reste le même d'un mot à l'autre (il est
// remis au départ, pas recréé) : en mode serveur, son flux gardé ne se rouvre pas à chaque mot.
// Un mot réussi (micro ou « Je l'ai dit ») produit `word_said`. En révision (`review`), chaque
// mot produit un `word_reviewed`, réussi seulement s'il a été dit sans échec au micro.
// Le dictionnaire mêle les deux : `reviewIds` désigne alors les mots en révision.
import { computed, nextTick, ref } from 'vue'

import PronText from '@/components/themes/PronText.vue'
import BpIcon from '@/components/ui/BpIcon.vue'
import { MicButton, SpeakButton } from '@/components/voice'
import { spokenAnswerOk } from '@/core/answers'
import type { MatchResult } from '@/core/match'
import type { Word } from '@/types/generated/theme'
import { isIsolatedWord, type WordDeck } from '@/core/dictionary'

import { pronLevel, useActivity, type ActivityResult } from './shared'

const props = withDefaults(
  defineProps<{
    /** Thème joué, ou tout paquet de mots qui en a l'allure (dictionnaire). */
    theme: WordDeck
    /** Mots à jouer ; par défaut, les `count` premiers du thème. */
    words?: Word[]
    count?: number
    /** Révision : produit `word_reviewed` au lieu de `word_said`. */
    review?: boolean
    /** Mots en révision, quand le paquet mêle révisions et mots nouveaux. */
    reviewIds?: ReadonlySet<string>
    /** Étiquettes affichées sur la carte, par identifiant de mot (« UK », « US »…). */
    badges?: Readonly<Record<string, string>>
    /** Ajoute la lecture de l'exemple, une fois la carte retournée. */
    exampleAudio?: boolean
  }>(),
  {
    words: undefined,
    count: 5,
    review: false,
    reviewIds: undefined,
    badges: undefined,
    exampleAudio: false,
  },
)

const emit = defineEmits<{ progress: [current: number, total: number]; done: [ActivityResult] }>()

const { fr, record, cheer, finale } = useActivity()

const list = computed(() => props.words ?? props.theme.words.slice(0, props.count))
const index = ref(0)
const word = computed(() => list.value[index.value]!)
const level = computed(() => pronLevel(props.theme, word.value.id))
const pronShown = computed(() => level.value === 'beginner')
const reviewing = computed(() => props.review || (props.reviewIds?.has(word.value.id) ?? false))
const badge = computed(() => props.badges?.[word.value.id])
const flipped = ref(false)
const said = ref(false)
const mic = ref<InstanceType<typeof MicButton> | null>(null)
// Échecs au micro sur le mot en cours : en révision, un échec et le mot n'est pas su
let failures = 0
let saidCount = 0
let ended = false

const kicker = computed(() => {
  const label = reviewing.value ? 'Révision' : props.words ? 'Mot' : 'Mot nouveau'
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
  if (reviewing.value)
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
  said.value = false
  mic.value?.reset(true)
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
          <span v-if="badge" class="badge">{{ badge }}</span>
          <span class="en" lang="en">{{ word.en }}</span>
          <PronText v-if="pronShown" :text="word.pron" :level="level" />
          <span class="hint"><BpIcon name="retry" :size="18" />Retourner</span>
        </span>
        <span class="face back">
          <span class="tag">En français</span>
          <span v-if="badge" class="badge">{{ badge }}</span>
          <span class="fr">{{ fr(word.fr) }}</span>
          <span class="ex">
            <b lang="en">{{ word.example.en }}</b>
            <span>{{ fr(word.example.fr) }}</span>
          </span>
        </span>
      </span>
    </button>
    <!-- En intermédiaire, la prononciation se demande hors de la carte : la carte est un bouton -->
    <p v-if="!pronShown && word.pron" class="pron-out">
      <PronText :text="word.pron" :level="level" />
    </p>

    <div class="say thumb-foot">
      <div class="replay">
        <SpeakButton :text="word.en" variant="pill" />
        <SpeakButton :text="word.en" speed="slow" variant="pill" />
        <SpeakButton
          v-if="exampleAudio && flipped"
          :text="word.example.en"
          label="L’exemple"
          variant="pill"
        />
      </div>
      <MicButton
        ref="mic"
        :expected="word.en"
        :isolated="isIsolatedWord(theme.id, word.en)"
        :idle-help="`Garde le doigt sur le micro et dis « ${word.en} ».`"
        :next="said ? (last ? 'Terminer' : 'Mot suivant') : undefined"
        @result="onResult"
        @said="success(true)"
        @next="next"
      />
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
  /* Un bouton, mais qui porte le contenu (le mot, sa prononciation, la traduction) : il reste
     sélectionnable, contrairement aux libellés de boutons (base.css) */
  user-select: text;
  -webkit-user-select: text;
  -webkit-touch-callout: default;
}

/* Les deux faces s'empilent dans la même case de grille, sans position absolue : la carte prend
   la hauteur de la plus haute face (340 px au moins) et grandit avec une expression longue,
   au lieu de la couper */
.flip-in {
  display: grid;
  min-height: 340px;
  transform-style: preserve-3d;
  transition: transform var(--t-flip) var(--ease-bounce);
}

.flip[aria-pressed='true'] .flip-in {
  transform: rotateY(180deg);
}

.face {
  grid-area: 1 / 1;
  position: relative;
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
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

/* Soleil sur les deux faces : la carte lagon comme la carte claire gardent le contraste */
.badge {
  align-self: flex-start;
  margin-top: 10px;
  padding: 4px 12px;
  border-radius: var(--r-pill);
  background: var(--sun);
  color: var(--on-bright);
  font-weight: 800;
  font-size: 15px;
}

.en {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: clamp(40px, 14vw, 68px);
  line-height: 1;
  margin-top: auto;
  overflow-wrap: anywhere;
}

:deep(.pron) {
  font-size: 22px;
  font-weight: 600;
  margin-top: 6px;
}

.pron-out {
  margin: 8px 0 0;
  text-align: center;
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
  overflow-wrap: anywhere;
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

.replay {
  display: flex;
  flex-wrap: wrap;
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
</style>
