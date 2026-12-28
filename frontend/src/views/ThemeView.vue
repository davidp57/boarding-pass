<script setup lang="ts">
// Page d'un thème : par où continuer (« Continuer : quiz d'écoute »), la mise à bord, puis l'accès
// direct à chaque activité avec son avancement ; les bonus sont repliés. Le conseil et l'avancement
// viennent de `core/theme-progress.ts` : l'écran n'a aucune règle de jeu.
// Des onglets passent d'un niveau à l'autre ; la page s'ouvre sur le niveau joué du profil
// (`core/levels.ts`), et un niveau pas encore écrit est grisé (« Bientôt »). L'onglet choisi
// s'écrit dans `?level=`, que chaque lien reporte jusqu'à l'activité.
// Les activités vivent sur `/play/:themeId/:activity` (`?dialogue=` pour les trous, la scène et
// la quête, `?chat=` pour le chat de jeu),
// le Défi à deux sur `/challenge/:themeId`, la Fiche conversation sur `/themes/:themeId/sheet`.
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { destination, flightNumber } from '@/components/themes/departures'
import CallsignCard from '@/components/themes/CallsignCard.vue'
import OfflineAudio from '@/components/themes/OfflineAudio.vue'
import { useBoarding } from '@/components/themes/boarding'
import LevelUpCard from '@/components/themes/LevelUpCard.vue'
import { useLevelUps } from '@/components/themes/levelUp'
import ProgressTag from '@/components/themes/ProgressTag.vue'
import { useRouteTheme } from '@/components/themes/useRouteTheme'
import { plural } from '@/components/progress/labels'
import {
  BpButton,
  BpIcon,
  IconButton,
  LoadState,
  ScreenHeader,
  SegmentedControl,
  toast,
  type IconName,
  type SegmentOption,
} from '@/components/ui'
import { usesCallsign } from '@/content/themes'
import { SPRINT_SIZE } from '@/core/bonus'
import { LEVEL_CODES, LEVEL_LABELS, LEVELS, levelsOf, type LevelId } from '@/core/levels'
import { hasGaps } from '@/core/scene'
import { nextActivity, themeProgress, type ActivityProgress } from '@/core/theme-progress'
import { isAsrAvailable } from '@/services/voice/asr'
import { useGameStore } from '@/stores/game'

const route = useRoute()
const router = useRouter()
const game = useGameStore()
const { content, title, file, level, defaultLevel, theme, levelQuery } = useRouteTheme()
const { status: contentStatus, retry: retryContent } = content
const { offerFor } = useLevelUps()

const themeId = computed(() => String(route.params.themeId ?? ''))

const tabs = computed<SegmentOption<LevelId>[]>(() => {
  const written = file.value ? levelsOf(file.value) : []
  return LEVELS.map((value) => ({
    value,
    label: LEVEL_LABELS[value],
    disabled: !written.includes(value),
    note: written.includes(value) ? LEVEL_CODES[value] : 'Bientôt',
  }))
})

function pickLevel(value: LevelId): void {
  const query = { ...route.query }
  if (value === defaultLevel.value) delete query.level
  else query.level = value
  void router.replace({ query })
}

/** Proposition de monter, sur l'onglet du niveau joué seulement. */
const offer = computed(() => (level.value === defaultLevel.value ? offerFor(themeId.value) : null))

/** `?level=` du niveau affiché, à ajouter à une adresse qui a déjà ou non une requête. */
function withLevel(path: string): string {
  const lvl = levelQuery.value.level
  if (typeof lvl !== 'string') return path
  return `${path}${path.includes('?') ? '&' : '?'}level=${encodeURIComponent(lvl)}`
}

interface ActivityLink {
  to: string
  title: string
  hint: string
  icon: IconName
  /** Absent pour ce qui se fait à deux : le journal n'en garde pas le niveau. */
  progress?: ActivityProgress
}

const playPath = (activity: string) => `/play/${encodeURIComponent(themeId.value)}/${activity}`
const play = (activity: string, dialogue?: string) =>
  withLevel(`${playPath(activity)}${dialogue ? `?dialogue=${encodeURIComponent(dialogue)}` : ''}`)

const progress = computed(() =>
  theme.value ? themeProgress(theme.value, game.state?.words ?? {}, game.events) : null,
)

/** Bouton « Continuer » : l'activité conseillée et son nom ; `null` quand tout est fait. */
const next = computed<{ to: string; label: string } | null>(() => {
  const t = theme.value
  const p = progress.value
  const state = game.state
  if (!t || !p || !state) return null
  const advice = nextActivity(t, p, state.words, state.today)
  switch (advice.kind) {
    case 'words':
      return {
        to: play('words'),
        label: `${p.words.status === 'new' ? 'Commencer' : 'Continuer'} : mots à dire`,
      }
    case 'quiz':
      return { to: play('quiz'), label: 'Continuer : quiz d’écoute' }
    case 'quiz-reverse':
      return { to: play('quiz-reverse'), label: 'Continuer : quiz inversé' }
    case 'gaps':
      return { to: play('gaps', advice.dialogueId), label: 'Continuer : dialogue à trous' }
    case 'scene':
      return { to: play('scene', advice.dialogueId), label: 'Continuer : scène jouée' }
    case 'review':
      return { to: withLevel(`${playPath('words')}?review=1`), label: 'Continuer : mots à revoir' }
    default:
      return null
  }
})

const { active, toggle } = useBoarding()
const aboard = computed(() => active.value.includes(themeId.value))
function board(): void {
  const change = toggle(themeId.value)
  if (change === 'boarded') toast('À bord ! Tes séances vont piocher ici.', { tone: 'ok' })
  if (change === 'removed')
    toast('Retiré de tes séances. Ta progression est gardée.', { tone: 'ok' })
}

const basics = computed<ActivityLink[]>(() => {
  const t = theme.value
  if (!t) return []
  return [
    {
      to: play('words'),
      title: 'Mots',
      hint: `${plural(t.words.length, 'mot')} à dire`,
      icon: 'mic',
      progress: progress.value?.words,
    },
    {
      to: play('quiz'),
      title: 'Quiz d’écoute',
      hint: 'Écoute l’anglais, trouve le sens',
      icon: 'speaker',
      progress: progress.value?.quiz,
    },
    {
      to: play('quiz-reverse'),
      title: 'Quiz inversé',
      hint: 'Lis le français, trouve l’anglais',
      icon: 'retry',
      progress: progress.value?.quizReverse,
    },
  ]
})

// Les quêtes (dialogues à choix) relèvent des activités bonus : elles n'ont ni trous ni scène
const dialogues = computed(() => (theme.value?.dialogues ?? []).filter((d) => d.kind !== 'quest'))

/** Bonus côté jeu : mission canapé, chats et quêtes, seulement si le thème en a. */
const games = computed<ActivityLink[]>(() => {
  const t = theme.value
  if (!t) return []
  const id = encodeURIComponent(themeId.value)
  const links: ActivityLink[] = []
  if (t.couchMission) {
    links.push({
      to: withLevel(`/play/${id}/couch`),
      title: 'Mission canapé',
      hint: '5 phrases à placer pendant une activité à deux',
      icon: 'duo',
      progress: progress.value?.couch,
    })
  }
  for (const chat of t.chats ?? []) {
    links.push({
      to: withLevel(`/play/${id}/chat?chat=${encodeURIComponent(chat.id)}`),
      title: `Chat de jeu : ${chat.title}`,
      hint: 'Réponds au micro à tes coéquipiers',
      icon: 'mic',
      progress: progress.value?.chats[chat.id],
    })
  }
  for (const quest of (t.dialogues ?? []).filter((d) => d.kind === 'quest')) {
    const endings = progress.value?.quests[quest.id]
    links.push({
      to: play('quest', quest.id),
      title: `Quête : ${quest.title}`,
      hint: `${plural(endings?.count?.total ?? 0, 'fin')} à découvrir`,
      icon: 'globe',
      progress: endings,
    })
  }
  return links
})

const duo = computed<ActivityLink[]>(() => [
  {
    to: withLevel(`/challenge/${encodeURIComponent(themeId.value)}`),
    title: 'Défi à deux',
    hint: 'Une question, une réponse, à deux',
    icon: 'duo',
  },
  {
    to: withLevel(`/themes/${encodeURIComponent(themeId.value)}/sheet`),
    title: 'Fiche conversation',
    hint: 'Les phrases utiles, sur une page',
    icon: 'passport',
  },
])

// Bonus de voix : la phrase la plus rapide demande la reconnaissance vocale (le chrono n'a pas de
// sens en auto-évaluation) et assez de phrases pour une série ; une chaîne par chaîne du thème
const voiceBonus = computed<ActivityLink[]>(() => {
  const t = theme.value
  if (!t) return []
  const links: ActivityLink[] = []
  if (isAsrAvailable() && t.words.length >= SPRINT_SIZE) {
    links.push({
      to: play('speed'),
      title: 'Phrase la plus rapide',
      hint: 'Dis-la vite, bats ton record',
      icon: 'mic',
      progress: progress.value?.speed,
    })
  }
  if (t.words.length > 0) {
    links.push({
      to: play('shadowing'),
      title: 'Shadowing',
      hint: 'Répète en même temps que la voix',
      icon: 'speaker',
      progress: progress.value?.shadowing,
    })
  }
  for (const chain of t.chains ?? []) {
    links.push({
      to: withLevel(
        `/play/${encodeURIComponent(themeId.value)}/chain?chain=${encodeURIComponent(chain.id)}`,
      ),
      title: chain.title,
      hint: 'Réponds aux questions, à voix haute',
      icon: 'duo',
      progress: progress.value?.chains[chain.id],
    })
  }
  return links
})

/** Sections repliées : elles allongeaient la page au-delà de trois écrans. */
const bonusSections = computed(() =>
  [
    { id: 'h-games', title: 'Côté jeu', links: games.value },
    { id: 'h-voice-bonus', title: 'Bonus de voix', links: voiceBonus.value },
  ].filter((section) => section.links.length > 0),
)
const bonusCount = computed(() => games.value.length + voiceBonus.value.length)
</script>

<template>
  <ScreenHeader
    :title="title ? destination(title) : 'Thème introuvable'"
    :back="{ name: 'themes' }"
    back-label="Retour aux thèmes"
  >
    <template #actions>
      <IconButton icon="gear" label="Réglages" :to="{ name: 'settings' }" />
    </template>
  </ScreenHeader>

  <div v-if="theme" class="body">
    <div class="gate">
      <span class="emoji" aria-hidden="true">{{ theme.emoji }}</span>
      <div>
        <p class="flight">Vol BP {{ flightNumber(theme.id) }} · {{ LEVEL_CODES[theme.level] }}</p>
        <p class="title">{{ theme.title }}</p>
      </div>
    </div>

    <SegmentedControl
      :model-value="theme.level"
      @update:model-value="pickLevel"
      label="Niveau"
      :options="tabs"
    />

    <div class="go-on">
      <BpButton v-if="next" :to="next.to">{{ next.label }}</BpButton>
      <p v-else-if="game.state" class="all-done">Tout est fait à ce niveau. Bravo !</p>
      <BpButton variant="ghost" block @click="board">{{
        aboard ? 'Retirer de mes séances' : 'Mettre à bord'
      }}</BpButton>
    </div>

    <LevelUpCard v-if="offer" :offer="offer" />

    <CallsignCard v-if="usesCallsign(theme.id)" />

    <OfflineAudio :theme-id="theme.id" />

    <section aria-labelledby="h-basics">
      <h2 id="h-basics">Activités</h2>
      <ul class="acts">
        <li v-for="act in basics" :key="act.to">
          <RouterLink :to="act.to" class="act">
            <BpIcon :name="act.icon" :size="26" />
            <span class="txt"
              ><strong>{{ act.title }}</strong
              ><small>{{ act.hint }}</small></span
            >
            <ProgressTag v-if="act.progress" :progress="act.progress" />
          </RouterLink>
        </li>
      </ul>
    </section>

    <section v-if="dialogues.length" aria-labelledby="h-dialogues">
      <h2 id="h-dialogues">Dialogues</h2>
      <ul class="acts">
        <li v-for="dialogue in dialogues" :key="dialogue.id" class="dialogue">
          <div class="top">
            <div class="txt">
              <strong>{{ dialogue.title }}</strong
              ><small>{{ dialogue.setting }}</small>
            </div>
            <ProgressTag v-if="progress" :progress="progress.dialogues[dialogue.id]!" />
          </div>
          <div class="pair">
            <RouterLink v-if="hasGaps(dialogue)" :to="play('gaps', dialogue.id)" class="chip">
              <span class="sr-only">{{ dialogue.title }} : </span>Dialogue à trous
            </RouterLink>
            <RouterLink :to="play('scene', dialogue.id)" class="chip chip--main">
              <span class="sr-only">{{ dialogue.title }} : </span>Scène jouée
            </RouterLink>
          </div>
        </li>
      </ul>
    </section>

    <details v-if="bonusCount" class="bonus">
      <summary>
        <h2>Bonus</h2>
        <span>{{ plural(bonusCount, 'activité') }}</span>
      </summary>
      <section v-for="section in bonusSections" :key="section.id" :aria-labelledby="section.id">
        <h3 :id="section.id">{{ section.title }}</h3>
        <ul class="acts">
          <li v-for="act in section.links" :key="act.to">
            <RouterLink :to="act.to" class="act">
              <BpIcon :name="act.icon" :size="26" />
              <span class="txt"
                ><strong>{{ act.title }}</strong
                ><small>{{ act.hint }}</small></span
              >
              <ProgressTag v-if="act.progress" :progress="act.progress" />
            </RouterLink>
          </li>
        </ul>
      </section>
    </details>

    <section aria-labelledby="h-duo">
      <h2 id="h-duo">À deux</h2>
      <ul class="acts">
        <li v-for="act in duo" :key="act.to">
          <RouterLink :to="act.to" class="act">
            <BpIcon :name="act.icon" :size="26" />
            <span class="txt"
              ><strong>{{ act.title }}</strong
              ><small>{{ act.hint }}</small></span
            >
            <ProgressTag v-if="act.progress" :progress="act.progress" />
          </RouterLink>
        </li>
      </ul>
    </section>
  </div>

  <div v-else-if="contentStatus !== 'ready'" class="body">
    <LoadState :failed="contentStatus === 'failed'" :retry="retryContent" />
  </div>

  <div v-else class="body">
    <p class="lost">Ce thème n’est plus au catalogue.</p>
    <RouterLink :to="{ name: 'themes' }" class="back">Voir les thèmes</RouterLink>
  </div>
</template>

<style scoped>
.body {
  padding: 4px var(--gutter) 24px;
  display: flex;
  flex-direction: column;
  gap: var(--gap);
}

.gate {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 16px;
  border-radius: var(--r-m);
  background: var(--board);
  color: var(--board-text);
}

.emoji {
  flex: none;
  font-size: var(--text-40);
  line-height: 1;
}

.flight {
  margin: 0;
  font-family: var(--f-display);
  font-weight: 700;
  font-size: var(--text-18);
  color: var(--board-ink);
  letter-spacing: 0.04em;
}

.title {
  margin: 0;
  font-weight: 700;
}

.go-on {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.all-done {
  margin: 0;
  font-weight: 700;
  text-align: center;
}

h2 {
  font-size: var(--text-24);
  margin-bottom: 8px;
}

h3 {
  font-size: var(--text-20);
  margin-bottom: 8px;
}

.bonus summary {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: var(--tap-main);
  padding: 0 14px;
  border-radius: var(--r-m);
  background: var(--sunk);
  color: var(--muted);
  font-weight: 700;
  font-size: var(--text-14);
  cursor: pointer;
  list-style: none;
}

.bonus summary::-webkit-details-marker {
  display: none;
}

.bonus summary h2 {
  flex: 1;
  margin: 0;
  color: var(--ink);
}

.bonus summary::after {
  content: '›';
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-30);
  line-height: 1;
  transform: rotate(90deg);
}

.bonus[open] summary::after {
  transform: rotate(-90deg);
}

.bonus section {
  margin-top: var(--gap);
}

.acts {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.act,
.dialogue {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  padding: 12px 14px;
  border-radius: var(--r-m);
  border: 2px solid var(--line);
  min-height: 64px;
  color: inherit;
  text-decoration: none;
}

.act :deep(svg) {
  flex: none;
  color: var(--lagoon);
}

.act:active {
  background: var(--sunk);
}

.txt {
  display: flex;
  flex-direction: column;
  /* À grand texte, l'avancement passe sous le titre */
  flex: 1 1 calc(60px + var(--text-grow) * 9);
  min-width: 0;
}

.txt strong {
  font-family: var(--f-display);
  /* « conversation » ne se coupe pas : 8vw le retient à grand texte */
  font-size: min(var(--text-22), 8vw);
  line-height: 1.1;
}

.txt small {
  color: var(--muted);
  font-size: var(--text-14);
}

.dialogue {
  flex-flow: column;
  align-items: stretch;
  gap: 10px;
}

.top {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 14px;
}

.pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.chip {
  min-height: var(--tap);
  display: grid;
  place-items: center;
  border-radius: var(--r-pill);
  border: 2px solid var(--line);
  font-weight: 700;
  font-size: var(--text-15);
  color: inherit;
  text-decoration: none;
  text-align: center;
  padding: 0 10px;
}

.chip--main {
  background: var(--tangerine);
  border-color: var(--tangerine);
  color: var(--on-bright);
}

.lost {
  margin: 0;
  color: var(--muted);
}

.back {
  font-weight: 700;
  color: var(--lagoon);
}
</style>
