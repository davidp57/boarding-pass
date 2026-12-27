<script setup lang="ts">
// Exercice « Dictionnaire » (BIZ-036) : l'apprenant choisit un palier de rareté ou le langage
// familier, avec un filtre sur la prononciation, puis joue un tirage de 10 mots au plus dans
// l'activité Mots. Le dictionnaire se charge à l'ouverture de l'écran, pas au démarrage de l'app.
// Les règles du tirage sont dans `core/dictionary.ts`.
import { computed, onMounted, ref, shallowRef } from 'vue'

import { WordCards, type ActivityResult } from '@/activities'
import { freshSeed } from '@/activities/text'
import { plural } from '@/components/progress/labels'
import BpButton from '@/components/ui/BpButton.vue'
import IconButton from '@/components/ui/IconButton.vue'
import ScreenHeader from '@/components/ui/ScreenHeader.vue'
import StepsBar from '@/components/ui/StepsBar.vue'
import SwitchToggle from '@/components/ui/SwitchToggle.vue'
import { useMicHold } from '@/components/voice'
import { useScreenAwake } from '@/services/pwa/wakeLock'
import { dictionaryWords, loadDictionary } from '@/content/dictionary'
import {
  countDue,
  DICTIONARY_CHOICES,
  DICTIONARY_TITLE,
  dictionaryDeck,
  DRAW_SIZE,
  drawDictionary,
  REGISTER_LABELS,
  selectWords,
  type DictionaryChoice,
} from '@/core/dictionary'
import { loadVocabularyAudioIndex } from '@/services/voice/audio'
import { useGameStore } from '@/stores/game'

import ActivityEnd from './play/ActivityEnd.vue'
import { useXpGain } from './play/useXpGain'

const CHOICES: Record<DictionaryChoice, { title: string; hint: string }> = {
  1: { title: 'Très courants', hint: 'Palier 1' },
  2: { title: 'Courants', hint: 'Palier 2' },
  3: { title: 'Moins courants', hint: 'Palier 3' },
  4: { title: 'Rares', hint: 'Palier 4' },
  5: { title: 'Très rares', hint: 'Palier 5' },
  slang: { title: 'Familier', hint: 'Langage de tous les jours, UK et US' },
}

const game = useGameStore()

const failed = ref(false)
async function load(): Promise<void> {
  failed.value = false
  try {
    await Promise.all([loadDictionary(), loadVocabularyAudioIndex()])
  } catch (error) {
    console.warn('Dictionnaire non chargé', error)
    failed.value = true
  }
}
onMounted(load)

// Le choix

const choice = ref<DictionaryChoice>(1)
const hardOnly = ref(false)
const ready = computed(() => dictionaryWords.value !== null && game.state !== null)

const rows = computed(() =>
  DICTIONARY_CHOICES.map((value) => {
    const words = selectWords(dictionaryWords.value ?? [], value, hardOnly.value)
    const due = game.state ? countDue(words, game.state.words, game.state.today) : 0
    return { value, words, due, ...CHOICES[value] }
  }),
)
const selected = computed(() => rows.value.find((row) => row.value === choice.value)!)
const startLabel = computed(() => {
  const count = Math.min(DRAW_SIZE, selected.value.words.length)
  return count > 0 ? `Tirer ${plural(count, 'mot')}` : 'Aucun mot à tirer'
})

// Le tirage

type Deck = ReturnType<typeof dictionaryDeck> & {
  reviewIds: ReadonlySet<string>
  badges: Record<string, string>
}
/** Tirage en cours, figé au départ ; `null` pendant le choix. */
const deck = shallowRef<Deck | null>(null)
const round = ref(0)
const step = ref({ current: 1, total: 1 })
const result = ref<ActivityResult | null>(null)
const xp = useXpGain()
// Le flux du micro reste ouvert d'un mot à l'autre, jusqu'au bilan
useMicHold(() => deck.value !== null && !result.value)
useScreenAwake(() => deck.value !== null && !result.value)

function draw(): void {
  const state = game.state
  if (!state || selected.value.words.length === 0) return
  const { words, reviewIds } = drawDictionary(
    selected.value.words,
    state.words,
    state.today,
    freshSeed(),
  )
  const badges = Object.fromEntries(
    words.flatMap((word) => {
      const label = REGISTER_LABELS[word.register]
      return label ? [[word.id, label]] : []
    }),
  )
  result.value = null
  round.value += 1
  xp.start()
  deck.value = { ...dictionaryDeck(words), reviewIds, badges }
}

function onDone(summary: ActivityResult): void {
  xp.finish()
  result.value = summary
}

function chooseAgain(): void {
  deck.value = null
  result.value = null
}
</script>

<template>
  <div class="dictionary">
    <template v-if="!deck">
      <ScreenHeader
        :title="DICTIONARY_TITLE"
        :back="{ name: 'home' }"
        back-label="Retour à l'accueil"
      />
      <div class="body">
        <template v-if="failed">
          <p class="lead" role="alert">
            Le dictionnaire n’a pas pu se charger. Vérifie ta connexion, puis réessaie.
          </p>
          <BpButton @click="load">Réessayer</BpButton>
        </template>
        <p v-else-if="!ready" class="lead">Le dictionnaire se charge…</p>
        <template v-else>
          <p class="lead">
            Des mots tirés au hasard, nouveaux et à revoir. Choisis où les prendre.
          </p>
          <ul class="choices" aria-label="Mots à travailler">
            <li v-for="row in rows" :key="row.value">
              <button
                type="button"
                :aria-pressed="choice === row.value"
                @click="choice = row.value"
              >
                <span class="txt">
                  <strong>{{ row.title }}</strong>
                  <small>{{ row.hint }}</small>
                </span>
                <span class="count">
                  <b>{{ plural(row.words.length, 'mot') }}</b>
                  <small v-if="row.due">{{ row.due }} à revoir</small>
                </span>
              </button>
            </li>
          </ul>
          <SwitchToggle
            v-model="hardOnly"
            label="Prononciation difficile"
            hint="Seulement les mots piégeux à dire"
          />
          <div class="thumb-foot">
            <p v-if="selected.words.length === 0" class="empty" role="status">
              Aucun mot ici avec ce filtre. Change de choix ou retire le filtre.
            </p>
            <BpButton :disabled="selected.words.length === 0" @click="draw">
              {{ startLabel }}
            </BpButton>
          </div>
        </template>
      </div>
    </template>

    <template v-else>
      <header class="top">
        <IconButton icon="close" label="Quitter l'activité" :to="{ name: 'home' }" />
        <StepsBar v-if="!result" :total="step.total" :current="step.current" />
      </header>
      <ActivityEnd
        v-if="result"
        :summary="result.summary"
        :gained="xp.gained.value"
        stamp="Mots dits"
        :place="DICTIONARY_TITLE"
        @replay="draw"
      >
        <BpButton variant="ghost" @click="chooseAgain">Choisir d’autres mots</BpButton>
      </ActivityEnd>
      <div v-else class="body">
        <WordCards
          :key="round"
          :theme="deck"
          :words="deck.words"
          :review-ids="deck.reviewIds"
          :badges="deck.badges"
          @progress="(current, total) => (step = { current, total })"
          @done="onDone"
        />
      </div>
    </template>
  </div>
</template>

<style scoped>
.dictionary {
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

.lead,
.empty {
  margin: 0;
  color: var(--muted);
}

.choices {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.choices button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  min-height: var(--tap-main);
  padding: 8px 14px;
  border-radius: var(--r-m);
  border: 2px solid var(--line);
  background: var(--surface);
  color: inherit;
  text-align: left;
}

.choices button[aria-pressed='true'] {
  border-color: var(--visa);
  background: color-mix(in srgb, var(--visa) 10%, var(--surface));
}

.txt,
.count {
  display: flex;
  flex-direction: column;
}

.txt strong {
  font-family: var(--f-display);
  font-size: 22px;
  line-height: 1.1;
}

.choices small {
  color: var(--muted);
  font-size: 14px;
}

.count {
  flex: none;
  text-align: right;
}

.count small {
  color: var(--tangerine-ink);
  font-weight: 700;
}
</style>
