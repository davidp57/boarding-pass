<script setup lang="ts">
// Accueil : en-tête mandarine (salut, série), carte d'embarquement qui le chevauche (niveau,
// titre, XP, joker), lancement de la séance, missions du jour, récompenses à portée.
// Tout vient de `useGameStore().state` : l'écran n'a aucune règle de jeu.
import { computed, toRef } from 'vue'

import MissionList from '@/components/progress/MissionList.vue'
import RewardList from '@/components/progress/RewardList.vue'
import { destinationCode } from '@/components/progress/labels'
import { useRewardReveal } from '@/components/progress/rewardReveal'
import { flightNumber, destination } from '@/components/themes/departures'
import {
  BoardingPass,
  BpButton,
  IconButton,
  StreakBadge,
  XpBar,
  toast,
  type PassCity,
} from '@/components/ui'
import { getTheme } from '@/content/themes'
import { accorder, levelTitle } from '@/core/state'
import { useAuthStore } from '@/stores/auth'
import { useGameStore } from '@/stores/game'
import { useProfileStore } from '@/stores/profile'

const profileStore = useProfileStore()
const auth = useAuthStore()
const game = useGameStore()

const profile = computed(() => profileStore.profile)
const genre = computed(() => profile.value?.genre ?? 'neutre')
const state = computed(() => game.state)
const name = computed(() => profile.value?.displayName || auth.account?.username || '')
const ready = computed(() =>
  accorder("{Prêt|Prête|Prêt·e} pour l'embarquement\u00a0?", genre.value),
)

/** Premier thème à bord : il donne le vol et la destination de la carte. */
const mainTheme = computed(() =>
  (profile.value?.activeThemes ?? []).map(getTheme).find((theme) => theme !== undefined),
)
const flight = computed(() => `BP ${mainTheme.value ? flightNumber(mainTheme.value.id) : '100'}`)
const from: PassCity = { code: 'FRA', name: 'Français' }
const to = computed<PassCity>(() =>
  mainTheme.value
    ? { code: destinationCode(mainTheme.value.title), name: destination(mainTheme.value.title) }
    : { code: 'ENG', name: 'Anglais' },
)

const fields = computed(() => {
  const s = state.value
  return [
    { label: accorder('{Passager|Passagère|Passager·e}', genre.value), value: name.value || '—' },
    { label: 'Niveau', value: s?.level.number ?? 1 },
    { label: 'Titre', value: s?.level.title ?? levelTitle(1, genre.value) },
  ]
})

const xp = computed(() => {
  const s = state.value
  const level = s?.level ?? { number: 1, xpInLevel: 0, xpPerLevel: 100 }
  const total = s?.xp.total ?? 0
  const left = level.xpPerLevel - level.xpInLevel
  return {
    total,
    min: total - level.xpInLevel,
    max: total + left,
    next: `encore ${left} XP pour ${levelTitle(level.number + 1, genre.value)}`,
  }
})

const streak = computed(() => state.value?.streak)
const joker = computed(() => {
  const s = streak.value
  if (!s) return ''
  if (s.jokerAvailable)
    return 'Joker de la semaine disponible : un jour manqué ne casse pas ta série.'
  return 'Joker de la semaine utilisé : il revient lundi.'
})

const missions = computed(() => state.value?.missions ?? [])
const missionsDone = computed(() => missions.value.filter((m) => m.done).length)

const rewards = computed(() => state.value?.rewards)
const fresh = useRewardReveal(
  rewards,
  computed(() => auth.account?.id),
  toRef(() => game.today),
)
const showRewards = computed(() => (rewards.value ?? []).some((r) => !r.claimedOn))

async function claim(id: string): Promise<void> {
  const reward = rewards.value?.find((r) => r.id === id)
  await game.record('reward_claimed', { rewardId: id })
  toast(`${reward?.label ?? 'Récompense'} : réclamée. Bonne fête !`, { tone: 'ok' })
}
</script>

<template>
  <header class="hello">
    <div class="greet">
      <h1>Hello{{ name ? `, ${name}` : '' }}</h1>
      <p>{{ ready }}</p>
    </div>
    <div class="corner">
      <StreakBadge :days="streak?.current ?? 0" />
      <IconButton icon="gear" label="Réglages" :to="{ name: 'settings' }" class="on-bright" />
    </div>
  </header>

  <BoardingPass overlap :flight="flight" :from="from" :to="to" :fields="fields">
    <div class="xp-row">
      <span>{{ xp.total }} XP</span><span>{{ xp.next }}</span>
    </div>
    <XpBar
      :value="xp.total"
      :min="xp.min"
      :max="xp.max"
      label="Progression du niveau"
      :value-text="`${xp.total} XP, ${xp.next}`"
    />
    <p v-if="joker" class="joker" :class="{ used: !streak?.jokerAvailable }">
      <span class="chip" aria-hidden="true">J</span>{{ joker }}
    </p>
  </BoardingPass>

  <div class="body">
    <BpButton :to="{ name: 'session' }">Lancer une séance de 10 minutes</BpButton>

    <section aria-labelledby="h-missions">
      <div class="head">
        <h2 id="h-missions">Missions du jour</h2>
        <span v-if="missions.length" class="count">{{ missionsDone }}/{{ missions.length }}</span>
      </div>
      <MissionList v-if="missions.length" :missions="missions" />
      <p v-else class="empty">
        Tes missions arrivent avec tes thèmes.
        <RouterLink :to="{ name: 'themes' }">Choisis une destination</RouterLink>
      </p>
    </section>

    <section v-if="showRewards" aria-labelledby="h-rewards">
      <div class="head">
        <h2 id="h-rewards">Récompenses</h2>
        <RouterLink class="more" :to="{ name: 'progress', hash: '#recompenses' }">
          Tout voir
        </RouterLink>
      </div>
      <RewardList compact :rewards="rewards ?? []" :xp="xp.total" :fresh="fresh" @claim="claim" />
    </section>
  </div>
</template>

<style scoped>
.hello {
  background: var(--tangerine);
  color: var(--on-bright);
  padding: 18px var(--gutter) 70px;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.hello h1 {
  font-size: 40px;
  overflow-wrap: anywhere;
}

.hello p {
  margin-top: 2px;
  font-weight: 600;
}

.corner {
  display: flex;
  align-items: center;
  gap: 8px;
}

.hello .on-bright {
  background: rgba(26, 18, 48, 0.12);
  color: var(--on-bright);
}

.xp-row {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  font-weight: 700;
  font-size: 14px;
  margin-bottom: 6px;
}

.xp-row span:last-child {
  color: var(--muted);
  text-align: right;
}

.joker {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 12px 0 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--muted);
}

.chip {
  flex: none;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-family: var(--f-display);
  font-weight: 800;
  background: var(--sun);
  color: var(--on-bright);
}

.joker.used .chip {
  background: var(--sunk);
  color: var(--muted);
  border: 2px dashed var(--line);
}

.body {
  padding: var(--gutter) var(--gutter) 24px;
  display: flex;
  flex-direction: column;
  gap: var(--gap);
}

.head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 8px;
}

h2 {
  font-size: 24px;
}

.count {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: 20px;
  color: var(--lagoon);
}

.more,
.empty a {
  font-weight: 700;
  color: var(--lagoon);
  text-underline-offset: 4px;
  min-height: var(--tap);
  display: inline-flex;
  align-items: center;
}

.empty {
  margin: 0;
  color: var(--muted);
}
</style>
