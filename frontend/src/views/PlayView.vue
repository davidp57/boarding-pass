<script setup lang="ts">
// Lancement autonome d'une activité : `/play/:themeId/:activity`, avec `?dialogue=<id>` pour
// `gaps` et `scene` (par défaut, la première scène du thème) et pour `quest` (par défaut, la
// première quête), `?chat=<id>` pour `chat` (par défaut, le premier chat du thème), `?review=1` pour
// `words` (les mots à revoir au lieu des mots nouveaux). Charge le thème, lance l'activité
// en plein écran et montre une petite fin : le bilan de l'activité et l'XP gagnée.
import { computed, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'

import {
  CouchMission,
  GameChat,
  GapDialogue,
  isActivityKind,
  ListeningQuiz,
  needsDialogue,
  PlayScene,
  RpgQuest,
  QuestionChain,
  Shadowing,
  SpeedPhrase,
  WordCards,
  type ActivityResult,
} from '@/activities'
import BpButton from '@/components/ui/BpButton.vue'
import IconButton from '@/components/ui/IconButton.vue'
import LoadState from '@/components/ui/LoadState.vue'
import { useMicHold } from '@/components/voice'
import StepsBar from '@/components/ui/StepsBar.vue'
import { useRouteTheme } from '@/components/themes/useRouteTheme'
import { dueWords, wordsToSay } from '@/core/theme-progress'
import { useScreenAwake } from '@/services/pwa/wakeLock'
import { isAsrAvailable } from '@/services/voice/asr'
import { useGameStore } from '@/stores/game'
import type { Word } from '@/types/generated/theme'

import ActivityEnd from './play/ActivityEnd.vue'
import { useXpGain } from './play/useXpGain'

const route = useRoute()

const kind = computed(() => String(route.params.activity))
// Le niveau vient de `?level=` (onglet de la page du thème), sinon du profil
const { content, theme, levelQuery } = useRouteTheme({ freeze: true })
const { status: contentStatus, retry: retryContent } = content
const loading = computed(() => contentStatus.value !== 'ready')
const game = useGameStore()

const dialogue = computed(() => {
  const dialogues = theme.value?.dialogues ?? []
  const wanted = route.query.dialogue
  const found =
    typeof wanted === 'string'
      ? dialogues.find((d) => d.id === wanted)
      : dialogues.find((d) => (d.kind ?? 'scene') === 'scene')
  // Une quête se joue dans son activité bonus, pas en trous ni en scène
  return found && (found.kind ?? 'scene') === 'scene' ? found : undefined
})

/** Quête à jouer : `?dialogue=<id>`, sinon la première quête du thème. */
const quest = computed(() => {
  const quests = (theme.value?.dialogues ?? []).filter((d) => d.kind === 'quest')
  const wanted = route.query.dialogue
  return typeof wanted === 'string' ? quests.find((d) => d.id === wanted) : quests[0]
})

/** Chat de jeu : `?chat=<id>`, sinon le premier chat du thème. */
const chat = computed(() => {
  const chats = theme.value?.chats ?? []
  const wanted = route.query.chat
  return typeof wanted === 'string' ? chats.find((c) => c.id === wanted) : chats[0]
})

// Chaîne question-réponse : `?chain=<id>`, par défaut la première du thème
const chain = computed(() => {
  const chains = theme.value?.chains ?? []
  const wanted = route.query.chain
  return typeof wanted === 'string' ? chains.find((c) => c.id === wanted) : chains[0]
})

const problem = computed(() => {
  if (!theme.value) return "Ce thème n'existe pas, ou plus."
  if (!isActivityKind(kind.value)) return "Cette activité n'existe pas."
  if (needsDialogue(kind.value) && !dialogue.value) return "Ce dialogue n'existe pas dans le thème."
  if (kind.value === 'quest' && !quest.value) return "Cette quête n'existe pas dans le thème."
  if (kind.value === 'chat' && !chat.value) return "Ce chat n'existe pas dans le thème."
  if (kind.value === 'couch' && !theme.value.couchMission) {
    return "Ce thème n'a pas de mission canapé."
  }
  if (kind.value === 'chain' && !chain.value) return "Cette chaîne n'existe pas dans le thème."
  // Le chrono n'a pas de sens en auto-évaluation : sans reconnaissance vocale, l'activité est masquée
  if (kind.value === 'speed' && !isAsrAvailable())
    return "La phrase la plus rapide demande la reconnaissance vocale, que ce navigateur n'a pas."
  return null
})

/** Tampon de fin : le nom de l'activité, puis le lieu. */
const STAMP_TITLES: Record<string, string> = {
  words: 'Mots dits',
  quiz: 'Quiz',
  'quiz-reverse': 'Quiz',
  gaps: 'Dialogue',
  scene: 'Scène jouée',
  couch: 'Mission canapé',
  chat: 'Chat de jeu',
  quest: 'Quête',
  speed: 'Record',
  shadowing: 'Shadowing',
  chain: 'Chaîne',
}
const stampPlace = computed(() => {
  const place =
    kind.value === 'quest'
      ? quest.value?.title
      : kind.value === 'chat'
        ? chat.value?.title
        : isActivityKind(kind.value) && needsDialogue(kind.value)
          ? dialogue.value?.title
          : theme.value?.title
  return place?.split(/[:·]/)[0]?.trim() ?? ''
})

const step = ref({ current: 1, total: 1 })
const result = ref<ActivityResult | null>(null)
// Rejouer remonte l'activité avec un tirage neuf
const round = ref(0)
const xp = useXpGain()

// Mots de l'activité Mots, tirés une fois par manche : ceux qu'on dit changent l'état du jeu, et la
// liste ne doit pas bouger en route. Une adresse ouverte directement précède le journal : la manche
// repart quand il arrive.
const deckKey = computed(
  () =>
    `${theme.value?.id}/${theme.value?.level}/${kind.value}/${round.value}/${game.state !== null}`,
)
const deck = shallowRef<{ words: Word[]; review: boolean }>()
watch(
  deckKey,
  () => {
    const state = game.state
    if (kind.value !== 'words' || !theme.value || !state) return
    // `?words=` : des mots choisis, ceux qu'un quiz a vus ratés
    const wanted = typeof route.query.words === 'string' ? route.query.words.split(',') : []
    const chosen = theme.value.words.filter((word) => wanted.includes(word.id))
    if (chosen.length > 0) {
      deck.value = { words: chosen, review: false }
      return
    }
    const due = route.query.review ? dueWords(theme.value, state.words, state.today) : []
    deck.value =
      due.length > 0
        ? { words: due, review: true }
        : { words: wordsToSay(theme.value, state.words, game.events), review: false }
  },
  { immediate: true },
)
// Le flux du micro reste ouvert d'une étape et d'une manche à l'autre, jusqu'au bilan
const playing = computed(() => !loading.value && !problem.value && !result.value)
useMicHold(() => playing.value)
useScreenAwake(() => playing.value)

function onProgress(current: number, total: number): void {
  step.value = { current, total }
}

function onDone(summary: ActivityResult): void {
  xp.finish()
  result.value = summary
}

function replay(): void {
  result.value = null
  xp.start()
  step.value = { current: 1, total: 1 }
  round.value += 1
}

const missedWords = computed(() => result.value?.missed ?? [])
// « Revoir les mots ratés » garde cet écran et change d'activité : l'ancien bilan s'efface
watch([kind, () => route.query.words], () => {
  if (route.name === 'play') replay()
})
</script>

<template>
  <div class="play">
    <header class="top">
      <IconButton icon="close" label="Quitter l'activité" :to="{ name: 'home' }" />
      <StepsBar v-if="playing" :total="step.total" :current="step.current" />
    </header>

    <div v-if="loading" class="body">
      <LoadState :failed="contentStatus === 'failed'" :retry="retryContent" />
    </div>

    <div v-else-if="problem" class="body problem">
      <h1>Oups</h1>
      <p>{{ problem }}</p>
      <BpButton :to="{ name: 'themes' }">Voir les thèmes</BpButton>
    </div>

    <ActivityEnd
      v-else-if="result"
      :summary="result.summary"
      :gained="xp.gained.value"
      :stamp="STAMP_TITLES[kind] ?? 'Bravo'"
      :place="stampPlace"
      :unfinished="result.unfinished"
      @replay="replay"
    >
      <BpButton
        v-if="missedWords.length > 0"
        variant="ghost"
        block
        :to="{
          name: 'play',
          params: { themeId: theme!.id, activity: 'words' },
          query: { ...levelQuery, words: missedWords.join(',') },
        }"
        >{{ missedWords.length > 1 ? 'Revoir les mots ratés' : 'Revoir le mot raté' }}</BpButton
      >
      <BpButton
        variant="ghost"
        :to="{ name: 'theme', params: { themeId: theme!.id }, query: levelQuery }"
        >Retour au thème</BpButton
      >
    </ActivityEnd>

    <div v-else class="body">
      <WordCards
        v-if="kind === 'words'"
        :key="deckKey"
        :theme="theme!"
        :words="deck?.words"
        :review="deck?.review"
        @progress="onProgress"
        @done="onDone"
      />
      <ListeningQuiz
        v-else-if="kind === 'quiz' || kind === 'quiz-reverse'"
        :key="`${kind}-${round}`"
        :theme="theme!"
        :reverse="kind === 'quiz-reverse'"
        @progress="onProgress"
        @done="onDone"
      />
      <GapDialogue
        v-else-if="kind === 'gaps'"
        :key="round"
        :theme="theme!"
        :dialogue="dialogue!"
        @progress="onProgress"
        @done="onDone"
      />
      <CouchMission
        v-else-if="kind === 'couch'"
        :key="round"
        :theme="theme!"
        @progress="onProgress"
        @done="onDone"
      />
      <GameChat
        v-else-if="kind === 'chat'"
        :key="round"
        :theme="theme!"
        :chat="chat!"
        @progress="onProgress"
        @done="onDone"
      />
      <RpgQuest
        v-else-if="kind === 'quest'"
        :key="round"
        :theme="theme!"
        :dialogue="quest!"
        @progress="onProgress"
        @done="onDone"
      />
      <SpeedPhrase
        v-else-if="kind === 'speed'"
        :key="round"
        :theme="theme!"
        @progress="onProgress"
        @done="onDone"
      />
      <Shadowing
        v-else-if="kind === 'shadowing'"
        :key="round"
        :theme="theme!"
        @progress="onProgress"
        @done="onDone"
      />
      <QuestionChain
        v-else-if="kind === 'chain'"
        :key="round"
        :theme="theme!"
        :chain="chain!"
        @progress="onProgress"
        @done="onDone"
      />
      <PlayScene
        v-else
        :key="round"
        :theme="theme!"
        :dialogue="dialogue!"
        @progress="onProgress"
        @done="onDone"
      />
    </div>
  </div>
</template>

<style scoped>
.play {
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

.problem h1 {
  font-size: var(--text-40);
}
</style>
