<script setup lang="ts">
// Accueil : en-tête mandarine (salut, série), carte d'embarquement qui le chevauche (niveau,
// titre, XP, joker), lancement de la séance, mes thèmes (accès direct à leurs exercices),
// dictionnaire (mots hors thème, hors séance),
// missions du jour, récompenses à portée. Un thème maîtrisé à son niveau propose d'en monter
// (une proposition à la fois, BIZ-024). Une nouvelle version de l'app ne s'annonce qu'ici
// (`UpdateSheet`).
// Tout vient de `useGameStore().state` : l'écran n'a aucune règle de jeu.
import { computed, toRef } from 'vue'

import MissionList from '@/components/progress/MissionList.vue'
import RewardList from '@/components/progress/RewardList.vue'
import { destinationCode, plural } from '@/components/progress/labels'
import { useRewardReveal } from '@/components/progress/rewardReveal'
import { flightNumber, destination } from '@/components/themes/departures'
import UpdateSheet from '@/components/shell/UpdateSheet.vue'
import LevelUpCard from '@/components/themes/LevelUpCard.vue'
import { useLevelUps } from '@/components/themes/levelUp'
import ResumeSession from '@/components/session/ResumeSession.vue'
import { useSavedSession } from '@/components/session/useSavedSession'
import {
  BoardingPass,
  BpButton,
  IconButton,
  StreakBadge,
  XpBar,
  toast,
  type PassCity,
} from '@/components/ui'
import { getSummary, type ThemeSummary } from '@/content/themes'
import { DICTIONARY_TITLE, dueInJournal } from '@/core/dictionary'
import { LEVEL_CODES, playLevel } from '@/core/levels'
import { accorder, levelTitle } from '@/core/state'
import { useAuthStore } from '@/stores/auth'
import { useGameStore } from '@/stores/game'
import { useProfileStore } from '@/stores/profile'

/** Liste des thèmes : on met un thème à bord depuis sa page. */
const THEMES = { name: 'themes' }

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

/** Thèmes à bord encore au catalogue, dans l'ordre du profil. */
const myThemes = computed(() =>
  (profile.value?.activeThemes ?? []).map(getSummary).filter((theme) => theme !== undefined),
)

/** Mots du dictionnaire à revoir : la séance ne les propose pas, l'accueil les signale. */
const dictionaryDue = computed(() =>
  state.value ? dueInJournal(state.value.words, state.value.today) : 0,
)

/** Séance en pause : la reprendre est alors le geste principal. */
const { saved: paused } = useSavedSession()

const { activeOffers } = useLevelUps()
/** Une proposition de monter à la fois : la première des thèmes à bord. */
const offer = computed(() => activeOffers.value[0] ?? null)

/** Niveau joué d'un thème à bord, en code européen (A1, A2, B1). */
function levelCode(theme: ThemeSummary): string {
  const level = playLevel(theme, profile.value ?? {})
  return level ? LEVEL_CODES[level] : ''
}

/** Premier thème à bord : il donne le vol et la destination de la carte. */
const mainTheme = computed(() => myThemes.value[0])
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
  computed(() => auth.accountKey),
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
    <ResumeSession />
    <!-- Sans thème à bord, la séance serait vide : le bouton mène à ce qui manque -->
    <BpButton v-if="profile && !myThemes.length" :to="THEMES">Choisir mes thèmes</BpButton>
    <BpButton v-else :to="{ name: 'session' }" :variant="paused ? 'ghost' : 'primary'" block
      >Lancer une séance de 10 minutes</BpButton
    >

    <LevelUpCard v-if="offer" :offer="offer" />

    <section aria-labelledby="h-mine">
      <div class="head">
        <h2 id="h-mine">Mes thèmes</h2>
        <RouterLink v-if="myThemes.length" class="more" :to="THEMES">Changer</RouterLink>
      </div>
      <ul v-if="myThemes.length" class="mine">
        <li v-for="theme in myThemes" :key="theme.id">
          <RouterLink :to="{ name: 'theme', params: { themeId: theme.id } }" class="mine-link">
            <span class="emoji" aria-hidden="true">{{ theme.emoji }}</span>
            <span class="txt"
              ><strong>{{ destination(theme.title) }}</strong
              ><small>{{ theme.title }} · {{ levelCode(theme) }}</small></span
            >
            <span class="go" aria-hidden="true">›</span>
          </RouterLink>
        </li>
      </ul>
      <p v-else class="empty">
        Aucun thème à bord : tes séances n’ont rien à piocher.
        <RouterLink :to="THEMES">Choisis tes thèmes</RouterLink>
      </p>
    </section>

    <section aria-labelledby="h-dictionary">
      <h2 id="h-dictionary" class="solo">Hors thème</h2>
      <RouterLink :to="{ name: 'dictionary' }" class="mine-link">
        <span class="emoji" aria-hidden="true">📖</span>
        <span class="txt"
          ><strong>{{ DICTIONARY_TITLE }}</strong
          ><small>{{
            dictionaryDue ? `${plural(dictionaryDue, 'mot')} à revoir` : 'Des mots tirés au hasard'
          }}</small></span
        >
        <span class="go" aria-hidden="true">›</span>
      </RouterLink>
    </section>

    <section aria-labelledby="h-missions">
      <div class="head">
        <h2 id="h-missions">Missions du jour</h2>
        <span v-if="missions.length" class="count">{{ missionsDone }}/{{ missions.length }}</span>
      </div>
      <MissionList v-if="missions.length" :missions="missions" />
      <p v-else class="empty">
        Tes missions arrivent avec tes thèmes.
        <RouterLink :to="THEMES">Choisis une destination</RouterLink>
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

  <UpdateSheet />
</template>

<style scoped>
.hello {
  background: var(--tangerine);
  color: var(--on-bright);
  padding: 18px var(--gutter) 70px;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

/* À grand texte, la série et les réglages passent sous le nom */
.greet {
  flex: 1 1 calc(60px + var(--text-grow) * 20);
  /* « l'embarquement ? » tient : sinon, sur 320 px, la page déborderait */
  min-width: 120px;
}

.hello h1 {
  font-size: var(--text-40);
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
  font-size: var(--text-14);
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
  font-size: var(--text-14);
  font-weight: 600;
  color: var(--muted);
}

.chip {
  flex: none;
  width: calc(26px + var(--text-grow));
  height: calc(26px + var(--text-grow));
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
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 8px;
}

h2 {
  font-size: var(--text-24);
}

.solo {
  margin-bottom: 8px;
}

.count {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-20);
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

.mine {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.mine-link {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  min-height: var(--tap-main);
  padding: 10px 14px;
  border-radius: var(--r-m);
  border: 2px solid var(--line);
  background: var(--surface);
  color: inherit;
  text-decoration: none;
}

.mine-link .emoji {
  font-size: var(--text-28);
}

.mine-link .txt {
  display: flex;
  flex-direction: column;
}

.mine-link strong {
  font-family: var(--f-display);
  /* « Dictionnaire » ne se coupe pas : 8vw le retient à grand texte */
  font-size: min(var(--text-22), 8vw);
}

.mine-link small {
  color: var(--muted);
  font-size: var(--text-14);
}

.go {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-30);
  line-height: 1;
  color: var(--tangerine-ink);
}
</style>
