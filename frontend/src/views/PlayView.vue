<script setup lang="ts">
// Lancement autonome d'une activité : `/play/:themeId/:activity`, avec `?dialogue=<id>` pour
// `gaps` et `scene` (par défaut, la première scène du thème) et pour `quest` (par défaut, la
// première quête), `?chat=<id>` pour `chat` (par défaut, le premier chat du thème). Charge le thème, lance l'activité
// en plein écran et montre une petite fin : le bilan de l'activité et l'XP gagnée.
import { computed, ref } from 'vue'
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
import FlapText from '@/components/ui/FlapText.vue'
import IconButton from '@/components/ui/IconButton.vue'
import { useMicHold } from '@/components/voice'
import PassportPage from '@/components/ui/PassportPage.vue'
import PassportStamp from '@/components/ui/PassportStamp.vue'
import StepsBar from '@/components/ui/StepsBar.vue'
import { useRouteTheme } from '@/components/themes/useRouteTheme'
import { themes } from '@/content/themes'
import { computeState } from '@/core/state'
import { isAsrAvailable } from '@/services/voice/asr'
import { useAuthStore } from '@/stores/auth'
import { useGameStore } from '@/stores/game'
import { useProfileStore } from '@/stores/profile'

const route = useRoute()
const game = useGameStore()
const auth = useAuthStore()
const profileStore = useProfileStore()

const kind = computed(() => String(route.params.activity))
// Le niveau vient de `?level=` (onglet de la page du thème), sinon du profil
const { theme } = useRouteTheme()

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

/** Tampon de fin : le nom de l'activité, le lieu, la date. */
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
const stampLines = computed(() => {
  const date = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
  const place =
    kind.value === 'quest'
      ? quest.value?.title
      : kind.value === 'chat'
        ? chat.value?.title
        : isActivityKind(kind.value) && needsDialogue(kind.value)
          ? dialogue.value?.title
          : theme.value?.title
  return [place?.split(/[:·]/)[0]?.trim() ?? '', date].filter(Boolean)
})

const step = ref({ current: 1, total: 1 })
const result = ref<ActivityResult | null>(null)
// Rejouer remonte l'activité avec un tirage neuf
const round = ref(0)
// Le journal peut finir de se charger après l'ouverture de l'écran (lien direct, rechargement) :
// l'XP de départ se recalcule donc à la fin, sur les événements antérieurs au lancement
let startedAt = Date.now()
const gained = ref<number | null>(null)
// Le flux du micro reste ouvert d'une étape et d'une manche à l'autre, jusqu'au bilan
useMicHold(() => !problem.value && !result.value)

function xpBefore(instant: number): number | null {
  const profile = profileStore.profile
  const account = auth.account
  if (!profile || !account || game.today === null) return null
  const before = game.events.filter((event) => Date.parse(event.ts) < instant)
  return computeState(before, { ...profile, id: String(account.id) }, themes, game.today).xp.total
}

function onProgress(current: number, total: number): void {
  step.value = { current, total }
}

function onDone(summary: ActivityResult): void {
  const xpNow = game.state?.xp.total
  const xpThen = xpBefore(startedAt)
  gained.value = xpNow === undefined || xpThen === null ? null : xpNow - xpThen
  result.value = summary
}

function replay(): void {
  result.value = null
  gained.value = null
  startedAt = Date.now()
  step.value = { current: 1, total: 1 }
  round.value += 1
}
</script>

<template>
  <div class="play">
    <header class="top">
      <IconButton icon="close" label="Quitter l'activité" :to="{ name: 'home' }" />
      <StepsBar v-if="!problem && !result" :total="step.total" :current="step.current" />
    </header>

    <div v-if="problem" class="body problem">
      <h1>Oups</h1>
      <p>{{ problem }}</p>
      <BpButton :to="{ name: 'themes' }">Voir les thèmes</BpButton>
    </div>

    <section v-else-if="result" class="end" aria-labelledby="end-title">
      <div class="end-head">
        <h1 id="end-title">Bien joué !</h1>
        <p>{{ result.summary }}</p>
        <p v-if="gained !== null" class="gain">
          <FlapText :text="`+${gained} XP`" animate />
        </p>
        <p v-if="gained === 0" class="note">
          L'XP de cette activité est déjà gagnée pour aujourd'hui.
        </p>
      </div>
      <div class="body end-actions">
        <PassportPage shake>
          <PassportStamp :title="STAMP_TITLES[kind] ?? 'Bravo'" :lines="stampLines" slam />
        </PassportPage>
        <div class="spacer" />
        <div class="thumb-foot">
          <BpButton @click="replay">Rejouer</BpButton>
          <BpButton variant="ghost" :to="{ name: 'themes' }">Retour aux thèmes</BpButton>
        </div>
      </div>
    </section>

    <div v-else class="body">
      <WordCards
        v-if="kind === 'words'"
        :key="round"
        :theme="theme!"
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

.problem h1 {
  font-size: 40px;
}

.end {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.end-head {
  background: var(--visa-head);
  color: #fff;
  padding: 26px var(--gutter) 30px;
  text-align: center;
}

.end-head h1 {
  font-size: 44px;
}

.end-head p {
  font-weight: 600;
  opacity: 0.92;
}

.gain {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: 76px;
  line-height: 1;
  color: var(--sun);
  margin-top: 10px;
}

.end-head .gain {
  opacity: 1;
}

.note {
  margin-top: 8px;
  font-size: 15px;
}

.end-actions {
  padding-top: 24px;
}

.spacer {
  flex: 1;
}
</style>
