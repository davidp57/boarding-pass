<script setup lang="ts">
// Exercice « Dictionnaire » (BIZ-036) : l'apprenant choisit un palier de rareté ou le langage
// familier, avec un filtre sur la prononciation, puis joue un tirage de 10 mots au plus dans
// l'activité Mots. Le tirage se fait aussi sur son carnet, les mots qu'il a mis de côté. En tête, une
// recherche dans tout le dictionnaire (BIZ-055). Le dictionnaire se charge à l'ouverture de l'écran,
// pas au démarrage de l'app.
// L'exercice a sa propre adresse, en plein cadre : partout ailleurs, la navigation basse reste.
// Les règles (tirage, recherche, avancement) sont dans `core/dictionary.ts`.
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { WordCards, type ActivityResult } from '@/activities'
import { freshSeed } from '@/activities/text'
import NotebookStar from '@/components/dictionary/NotebookStar.vue'
import OfflineDictionary from '@/components/dictionary/OfflineDictionary.vue'
import WordList from '@/components/dictionary/WordList.vue'
import WordSheet from '@/components/dictionary/WordSheet.vue'
import { plural } from '@/components/progress/labels'
import BpButton from '@/components/ui/BpButton.vue'
import IconButton from '@/components/ui/IconButton.vue'
import ScreenHeader from '@/components/ui/ScreenHeader.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import StepsBar from '@/components/ui/StepsBar.vue'
import SwitchToggle from '@/components/ui/SwitchToggle.vue'
import TextField from '@/components/ui/TextField.vue'
import XpBar from '@/components/ui/XpBar.vue'
import { provideAudioHome, useMicHold } from '@/components/voice'
import { useScreenAwake } from '@/services/pwa/wakeLock'
import { dictionaryWords, loadDictionary } from '@/content/dictionary'
import {
  countDue,
  countSaid,
  DICTIONARY_CHOICES,
  DICTIONARY_TITLE,
  dictionaryDeck,
  DRAW_SIZE,
  drawDictionary,
  notebookWords,
  REGISTER_LABELS,
  searchIndex,
  searchWords,
  selectWords,
  type DictionaryChoice,
  type VocabularyWord,
} from '@/core/dictionary'
import { useRetry } from '@/services/pwa/chunks'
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

/** Route de l'exercice. */
const EXERCISE = 'dictionary-exercise'
/** Résultats affichés, au plus : une ou deux lettres en donnent des centaines. */
const MAX_RESULTS = 50

const game = useGameStore()
const route = useRoute()
const router = useRouter()
provideAudioHome('dictionary')

const failed = ref(false)
/** Les mots et leur index audio sont là ; les mots seuls peuvent l'être avant (Progrès les charge). */
const audioReady = ref(false)
async function load(): Promise<boolean> {
  failed.value = false
  try {
    await Promise.all([loadDictionary(), loadVocabularyAudioIndex()])
    audioReady.value = true
  } catch (error) {
    console.warn('Dictionnaire non chargé', error)
    failed.value = true
  }
  return !failed.value
}
onMounted(load)
const retry = useRetry(load)

const words = computed(() => dictionaryWords.value ?? [])

// La recherche

const query = ref('')
const index = computed(() => searchIndex(words.value))
/** `null` sans recherche en cours. */
const found = computed(() => searchWords(index.value, query.value))
const foundText = computed(() => {
  const count = found.value?.length ?? 0
  if (count === 0) return 'Aucun mot trouvé. Essaie un autre mot, en anglais ou en français.'
  const total = plural(count, 'mot trouvé', 'mots trouvés')
  return count > MAX_RESULTS ? `${total}. Voici les ${MAX_RESULTS} premiers.` : total
})

/** Range le clavier du téléphone : les résultats sont déjà là. */
function hideKeyboard(): void {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
}

const opened = shallowRef<VocabularyWord | null>(null)
const sheetOpen = ref(false)
function openCard(word: VocabularyWord): void {
  opened.value = word
  sheetOpen.value = true
}

/** Le mot retiré du carnet a quitté la liste, son bouton aussi : le focus revient au carnet. */
function restoreFocus(): void {
  // Après la fermeture, qui rend elle-même le focus quand le bouton existe encore
  setTimeout(() => {
    // Resté sur « Fermer », déjà caché, ou retombé sur la page : dans les deux cas, il est perdu
    const active = document.activeElement
    if (active && active !== document.body && !active.closest('dialog')) return
    root.value?.querySelector<HTMLElement>('.seg [aria-pressed="true"]')?.focus()
  })
}
const root = ref<HTMLElement | null>(null)
watch(sheetOpen, (value) => !value && restoreFocus())

// L'avancement

const said = computed(() => (game.state ? countSaid(words.value, game.state.words) : 0))
const saidText = computed(
  () =>
    `${plural(said.value, 'mot dit', 'mots dits')} sur ${words.value.length.toLocaleString('fr-FR')}`,
)

// Le choix

type Source = 'all' | 'notebook'
const source = ref<Source>('all')
const notebook = computed(() => notebookWords(words.value, game.state?.notebook ?? []))
const sources = computed<{ value: Source; label: string }[]>(() => [
  { value: 'all', label: 'Tous les mots' },
  { value: 'notebook', label: `Mon carnet (${notebook.value.length})` },
])

const choice = ref<DictionaryChoice>(1)
const hardOnly = ref(false)
const ready = computed(() => dictionaryWords.value !== null && game.state !== null)

const rows = computed(() =>
  DICTIONARY_CHOICES.map((value) => {
    const chosen = selectWords(words.value, value, hardOnly.value)
    const due = game.state ? countDue(chosen, game.state.words, game.state.today) : 0
    const done = game.state ? countSaid(chosen, game.state.words) : 0
    return { value, words: chosen, due, done, ...CHOICES[value] }
  }),
)
const selected = computed(() => rows.value.find((row) => row.value === choice.value)!)
/** Mots où le tirage se fait. */
const pool = computed(() => (source.value === 'notebook' ? notebook.value : selected.value.words))
const startLabel = computed(() => {
  const count = Math.min(DRAW_SIZE, pool.value.length)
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
  if (!state) return
  // Un carnet vidé pendant l'exercice ne se rejoue pas : retour au choix
  if (pool.value.length === 0) return chooseAgain()
  const { words: drawn, reviewIds } = drawDictionary(
    pool.value,
    state.words,
    state.today,
    freshSeed(),
  )
  const badges = Object.fromEntries(
    drawn.flatMap((word) => {
      const label = REGISTER_LABELS[word.register]
      return label ? [[word.id, label]] : []
    }),
  )
  result.value = null
  round.value += 1
  xp.start()
  deck.value = { ...dictionaryDeck(drawn), reviewIds, badges }
  if (route.name !== EXERCISE) void router.push({ name: EXERCISE })
}

function onDone(summary: ActivityResult): void {
  xp.finish()
  result.value = summary
}

function clear(): void {
  deck.value = null
  result.value = null
}

/** Retour au choix des mots ; chaque mot dit est déjà dans le journal. */
function chooseAgain(): void {
  clear()
  // On n'arrive à l'exercice que depuis le choix : c'est l'entrée d'avant dans l'historique
  router.back()
}

watch(
  () => route.name,
  (name) => {
    // Retour du navigateur : le tirage s'arrête
    if (name !== EXERCISE) clear()
    // Page rechargée, ou « avancer » du navigateur : plus de tirage à montrer
    else if (!deck.value) void router.replace({ name: 'dictionary' })
  },
  { immediate: true },
)
</script>

<template>
  <div ref="root" class="dictionary">
    <template v-if="!deck">
      <ScreenHeader :title="DICTIONARY_TITLE" />
      <div class="body">
        <template v-if="failed">
          <p class="lead" role="alert">
            Le dictionnaire n’a pas pu se charger. Vérifie ta connexion, puis réessaie.
          </p>
          <BpButton @click="retry">Réessayer</BpButton>
        </template>
        <p v-else-if="!ready" class="lead">Le dictionnaire se charge…</p>
        <template v-else>
          <form role="search" @submit.prevent="hideKeyboard">
            <TextField v-model="query" type="search" label="Chercher un mot" />
          </form>
          <!-- Toujours là : un lecteur d'écran n'annonce que ce qui change dans une zone déjà posée -->
          <p :class="found ? 'lead' : 'sr-only'" role="status">{{ found ? foundText : '' }}</p>
          <template v-if="found">
            <WordList
              v-if="found.length > 0"
              :words="found.slice(0, MAX_RESULTS)"
              label="Mots trouvés"
              @open="openCard"
            />
          </template>
          <template v-else>
            <div class="said">
              <p>{{ saidText }}</p>
              <XpBar
                :value="said"
                :max="words.length"
                size="s"
                label="Avancement du dictionnaire"
                :value-text="saidText"
              />
            </div>
            <SegmentedControl v-model="source" label="Où prendre les mots" :options="sources" />
            <template v-if="source === 'all'">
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
                      <small>
                        {{ plural(row.done, 'dit')
                        }}<span v-if="row.due" class="due"> · {{ row.due }} à revoir</span>
                      </small>
                    </span>
                  </button>
                </li>
              </ul>
              <SwitchToggle
                v-model="hardOnly"
                label="Prononciation difficile"
                hint="Seulement les mots piégeux à dire"
              />
            </template>
            <p v-else-if="notebook.length === 0" class="lead">
              Ton carnet est vide. Cherche un mot, ouvre sa carte, puis touche l’étoile pour le
              retrouver ici.
            </p>
            <WordList v-else :words="notebook" label="Mots du carnet" @open="openCard" />
          </template>
          <!-- Caché plutôt que retiré : une recherche ne coupe pas un téléchargement -->
          <div v-show="!found && source === 'all'" class="offline-slot">
            <OfflineDictionary v-if="audioReady" :words="words" />
          </div>
          <div v-if="!found && (source === 'all' || notebook.length > 0)" class="thumb-foot">
            <p v-if="pool.length === 0" class="empty" role="status">
              Aucun mot ici avec ce filtre. Change de choix ou retire le filtre.
            </p>
            <BpButton :disabled="pool.length === 0" @click="draw">
              {{ startLabel }}
            </BpButton>
          </div>
          <WordSheet v-model:open="sheetOpen" :word="opened" />
        </template>
      </div>
    </template>

    <template v-else>
      <header class="top">
        <IconButton icon="close" label="Quitter l'activité" @click="chooseAgain" />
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
        >
          <template #card-action="{ word }"><NotebookStar :word-id="word.id" /></template>
        </WordCards>
      </div>
    </template>
  </div>
</template>

<style scoped>
.dictionary {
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

.lead,
.empty {
  margin: 0;
  color: var(--muted);
}

/* Rien à télécharger (app construite sans audio) : pas d'espace en trop */
.offline-slot:empty {
  display: none;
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
  font-size: var(--text-22);
  line-height: 1.1;
}

.choices small {
  color: var(--muted);
  font-size: var(--text-14);
}

.count {
  flex: none;
  text-align: right;
}

.said {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-weight: 700;
}

.count .due {
  color: var(--tangerine-ink);
  font-weight: 700;
}
</style>
