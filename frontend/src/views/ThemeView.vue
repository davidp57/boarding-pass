<script setup lang="ts">
// Page d'un thème : accès direct à chaque activité. La mise à bord se fait dans les réglages.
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
import LevelUpCard from '@/components/themes/LevelUpCard.vue'
import { useLevelUps } from '@/components/themes/levelUp'
import { useRouteTheme } from '@/components/themes/useRouteTheme'
import { plural } from '@/components/progress/labels'
import {
  BpIcon,
  IconButton,
  ScreenHeader,
  SegmentedControl,
  type IconName,
  type SegmentOption,
} from '@/components/ui'
import { usesCallsign } from '@/content/themes'
import { SPRINT_SIZE } from '@/core/bonus'
import { LEVEL_CODES, LEVEL_LABELS, LEVELS, levelsOf, type LevelId } from '@/core/levels'
import { hasGaps } from '@/core/scene'
import { isAsrAvailable } from '@/services/voice/asr'
import { useGameStore } from '@/stores/game'

const route = useRoute()
const router = useRouter()
const game = useGameStore()
const { file, level, defaultLevel, theme, levelQuery } = useRouteTheme()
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

/** Mots du niveau affiché déjà dits juste au moins une fois (ils sont entrés dans les boîtes). */
const wordsSaid = computed(() => {
  const words = game.state?.words ?? {}
  return (theme.value?.words ?? []).filter((w) => `${themeId.value}/${w.id}` in words).length
})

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
}

const play = (activity: string, dialogue?: string) =>
  withLevel(
    `/play/${encodeURIComponent(themeId.value)}/${activity}${dialogue ? `?dialogue=${encodeURIComponent(dialogue)}` : ''}`,
  )

const basics = computed<ActivityLink[]>(() => {
  const t = theme.value
  if (!t) return []
  return [
    {
      to: play('words'),
      title: 'Mots',
      hint: `${plural(t.words.length, 'mot')} à dire, ${wordsSaid.value} déjà ${wordsSaid.value > 1 ? 'dits' : 'dit'}`,
      icon: 'mic',
    },
    {
      to: play('quiz'),
      title: 'Quiz d’écoute',
      hint: 'Écoute l’anglais, trouve le sens',
      icon: 'speaker',
    },
    {
      to: play('quiz-reverse'),
      title: 'Quiz inversé',
      hint: 'Lis le français, trouve l’anglais',
      icon: 'retry',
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
    })
  }
  for (const chat of t.chats ?? []) {
    links.push({
      to: withLevel(`/play/${id}/chat?chat=${encodeURIComponent(chat.id)}`),
      title: `Chat de jeu : ${chat.title}`,
      hint: 'Réponds au micro à tes coéquipiers',
      icon: 'mic',
    })
  }
  for (const quest of (t.dialogues ?? []).filter((d) => d.kind === 'quest')) {
    const found = game.state?.bonus.questEndings[`${t.id}/${quest.id}`]?.length ?? 0
    const total = quest.lines.filter((line) => line.ending).length
    links.push({
      to: play('quest', quest.id),
      title: `Quête : ${quest.title}`,
      hint: `${found}/${total} fins découvertes`,
      icon: 'globe',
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
    })
  }
  if (t.words.length > 0) {
    links.push({
      to: play('shadowing'),
      title: 'Shadowing',
      hint: 'Répète en même temps que la voix',
      icon: 'speaker',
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
    })
  }
  return links
})
</script>

<template>
  <ScreenHeader
    :title="theme ? destination(theme.title) : 'Thème introuvable'"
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

    <CallsignCard v-if="usesCallsign(theme.id)" />

    <LevelUpCard v-if="offer" :offer="offer" />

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
          </RouterLink>
        </li>
      </ul>
    </section>

    <section v-if="dialogues.length" aria-labelledby="h-dialogues">
      <h2 id="h-dialogues">Dialogues</h2>
      <ul class="acts">
        <li v-for="dialogue in dialogues" :key="dialogue.id" class="dialogue">
          <div class="txt">
            <strong>{{ dialogue.title }}</strong
            ><small>{{ dialogue.setting }}</small>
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

    <section v-if="games.length" aria-labelledby="h-games">
      <h2 id="h-games">Côté jeu</h2>
      <ul class="acts">
        <li v-for="act in games" :key="act.to">
          <RouterLink :to="act.to" class="act">
            <BpIcon :name="act.icon" :size="26" />
            <span class="txt"
              ><strong>{{ act.title }}</strong
              ><small>{{ act.hint }}</small></span
            >
          </RouterLink>
        </li>
      </ul>
    </section>

    <section v-if="voiceBonus.length" aria-labelledby="h-voice-bonus">
      <h2 id="h-voice-bonus">Bonus de voix</h2>
      <ul class="acts">
        <li v-for="act in voiceBonus" :key="act.to">
          <RouterLink :to="act.to" class="act">
            <BpIcon :name="act.icon" :size="26" />
            <span class="txt"
              ><strong>{{ act.title }}</strong
              ><small>{{ act.hint }}</small></span
            >
          </RouterLink>
        </li>
      </ul>
    </section>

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
          </RouterLink>
        </li>
      </ul>
    </section>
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
  font-size: 40px;
  line-height: 1;
}

.flight {
  margin: 0;
  font-family: var(--f-display);
  font-weight: 700;
  font-size: 18px;
  color: var(--board-ink);
  letter-spacing: 0.04em;
}

.title {
  margin: 0;
  font-weight: 700;
}

h2 {
  font-size: 24px;
  margin-bottom: 8px;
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
  flex: 1;
}

.txt strong {
  font-family: var(--f-display);
  font-size: 22px;
  line-height: 1.1;
}

.txt small {
  color: var(--muted);
  font-size: 14px;
}

.dialogue {
  flex-direction: column;
  align-items: stretch;
  gap: 10px;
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
  font-size: 15px;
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
