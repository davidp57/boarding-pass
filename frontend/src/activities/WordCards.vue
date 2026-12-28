<script setup lang="ts">
// Activité Mots (BIZ-003, BIZ-043) : une carte par mot, avec sa phrase d'exemple et leurs
// traductions. L'apprenant dit la phrase, entière : le mot appris doit y être. Le micro est prêt à
// être maintenu, et reste le même d'un mot à l'autre (il est remis au départ, pas recréé) : en mode
// serveur, son flux gardé ne se rouvre pas à chaque mot.
// Un mot réussi (micro ou « Je l'ai dit ») produit `word_said`. En révision (`review`), chaque
// mot produit un `word_reviewed`, réussi seulement s'il a été dit sans échec au micro
// (le mot dit seul n'en est pas un).
// Le dictionnaire mêle les deux : `reviewIds` désigne alors les mots en révision.
import { computed, nextTick, ref } from 'vue'

import { spokenAnswerOk } from '@/core/answers'
import { isMicFailure, type MatchResult } from '@/core/match'
import type { DeckWord, WordDeck } from '@/core/sentence'

import SentenceCard from './SentenceCard.vue'
import SentenceMic from './SentenceMic.vue'
import { pronLevel, useActivity, type ActivityResult } from './shared'

const props = withDefaults(
  defineProps<{
    /** Thème joué, ou tout paquet de mots qui en a l'allure (dictionnaire). */
    theme: WordDeck
    /** Mots à jouer ; par défaut, les `count` premiers du thème. */
    words?: DeckWord[]
    count?: number
    /** Révision : produit `word_reviewed` au lieu de `word_said`. */
    review?: boolean
    /** Mots en révision, quand le paquet mêle révisions et mots nouveaux. */
    reviewIds?: ReadonlySet<string>
    /** Étiquettes affichées sur la carte, par identifiant de mot (« UK », « US »…). */
    badges?: Readonly<Record<string, string>>
  }>(),
  {
    words: undefined,
    count: 5,
    review: false,
    reviewIds: undefined,
    badges: undefined,
  },
)

/** Bouton posé sur la carte du mot en cours (étoile du carnet). */
defineSlots<{ 'card-action'?(props: { word: DeckWord }): unknown }>()
const emit = defineEmits<{ progress: [current: number, total: number]; done: [ActivityResult] }>()

const { record, cheer, finale } = useActivity()

const list = computed(() => props.words ?? props.theme.words.slice(0, props.count))
const index = ref(0)
const word = computed(() => list.value[index.value]!)
const level = computed(() => pronLevel(props.theme, word.value.id))
const reviewing = computed(() => props.review || (props.reviewIds?.has(word.value.id) ?? false))
const badge = computed(() => props.badges?.[word.value.id])
const said = ref(false)
const missing = ref<readonly number[]>([])
const mic = ref<InstanceType<typeof SentenceMic> | null>(null)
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
  else if (isMicFailure(result)) failures += 1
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
  said.value = false
  mic.value?.reset(true)
  failures = 0
  emit('progress', index.value + 1, list.value.length)
  await nextTick()
  document.querySelector<HTMLElement>('.card')?.focus()
}
</script>

<template>
  <div class="words">
    <p class="kicker">{{ kicker }}</p>
    <SentenceCard :key="word.id" :word="word" :level="level" :badge="badge" :missing="missing">
      <template v-if="$slots['card-action']" #action>
        <slot name="card-action" :word="word" />
      </template>
    </SentenceCard>
    <div class="say thumb-foot thumb-foot--tall">
      <SentenceMic
        ref="mic"
        v-model:missing="missing"
        :word="word"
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
  gap: 12px;
  flex: 1;
}

/* Une ligne au plus : un titre de thème long ne prend pas la place de la phrase */
.kicker {
  color: var(--muted);
  font-weight: 700;
  font-size: var(--text-14);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
