<script setup lang="ts">
// Progrès : chiffres clés, passeport de tampons, récompenses réelles, mots par boîte Leitner,
// calendrier de série, records et fins des activités bonus, export JSON de la progression.
// Tout se lit dans `useGameStore().state` ; l'export y ajoute le journal brut et le profil.
import { computed, nextTick, onMounted, toRef } from 'vue'
import { useRoute } from 'vue-router'

import LeitnerBoxes from '@/components/progress/LeitnerBoxes.vue'
import RewardList from '@/components/progress/RewardList.vue'
import StreakCalendar from '@/components/progress/StreakCalendar.vue'
import { BADGE_LABELS, plural, shortDate } from '@/components/progress/labels'
import { useRewardReveal } from '@/components/progress/rewardReveal'
import {
  BpButton,
  IconButton,
  PassportPage,
  PassportStamp,
  ScreenHeader,
  toast,
} from '@/components/ui'
import { getTheme } from '@/content/themes'
import { BADGE_IDS } from '@/core/state'
import { useAuthStore } from '@/stores/auth'
import { useGameStore } from '@/stores/game'
import { useProfileStore } from '@/stores/profile'

const game = useGameStore()
const auth = useAuthStore()
const profileStore = useProfileStore()
const state = computed(() => game.state)
const route = useRoute()

// Le routeur remonte en haut de page : le lien « Tout voir » de l'accueil vise les récompenses
onMounted(async () => {
  if (!route.hash) return
  await nextTick()
  document.getElementById(route.hash.slice(1))?.scrollIntoView()
})

const TONES = ['bad', 'lagoon', 'visa'] as const
const TILTS = [-14, 9, -6, 12]

const stamps = computed(() =>
  (state.value?.badges ?? []).map((badge, i) => ({
    id: badge.id,
    title: BADGE_LABELS[badge.id].stamp,
    lines: [shortDate(badge.on, true)],
    tone: TONES[i % TONES.length]!,
    tilt: TILTS[i % TILTS.length]!,
  })),
)
const locked = computed(() => {
  const got = new Set((state.value?.badges ?? []).map((b) => b.id))
  return BADGE_IDS.filter((id) => !got.has(id)).map((id) => ({ id, ...BADGE_LABELS[id] }))
})

const wordCount = computed(() => Object.keys(state.value?.words ?? {}).length)

const rewards = computed(() => state.value?.rewards)
const fresh = useRewardReveal(
  rewards,
  computed(() => auth.account?.id),
  toRef(() => game.today),
)

async function claim(id: string): Promise<void> {
  const reward = rewards.value?.find((r) => r.id === id)
  await game.record('reward_claimed', { rewardId: id })
  toast(`${reward?.label ?? 'Récompense'} : réclamée. Bonne fête !`, { tone: 'ok' })
}

/** Records de vitesse, du plus récent au plus ancien. */
const sprints = computed(() =>
  Object.entries(state.value?.bonus.sprintRecords ?? {})
    .map(([key, record]) => {
      const [themeId = '', wordId = ''] = key.split('/')
      const theme = getTheme(themeId)
      return {
        key,
        en: theme?.words.find((w) => w.id === wordId)?.en ?? wordId,
        theme: theme?.title ?? themeId,
        seconds: (record.ms / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 }),
        on: record.on,
      }
    })
    .sort((a, b) => b.on.localeCompare(a.on)),
)

/** Quêtes commencées : fins découvertes sur le total des fins. */
const quests = computed(() =>
  Object.entries(state.value?.bonus.questEndings ?? {}).map(([key, found]) => {
    const [themeId = '', dialogueId = ''] = key.split('/')
    const dialogue = getTheme(themeId)?.dialogues.find((d) => d.id === dialogueId)
    const endings = (dialogue?.lines ?? []).filter((line) => line.ending)
    return {
      key,
      title: dialogue?.title ?? dialogueId,
      found: found.map((id) => endings.find((line) => line.id === id)?.ending ?? id),
      total: endings.length,
    }
  }),
)

function exportProgress(): void {
  const data = {
    format: 'boarding-pass-progression',
    version: 1,
    exportedAt: new Date().toISOString(),
    profile: profileStore.profile,
    events: game.events,
  }
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `boarding-pass-progression-${game.today ?? 'export'}.json`
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  toast(`Progression exportée : ${plural(game.events.length, 'action')}.`, { tone: 'ok' })
}
</script>

<template>
  <ScreenHeader title="Progrès">
    <template #actions>
      <IconButton icon="gear" label="Réglages" :to="{ name: 'settings' }" />
    </template>
  </ScreenHeader>

  <div class="body">
    <dl class="stats">
      <div>
        <dt>XP</dt>
        <dd>{{ state?.xp.total ?? 0 }}</dd>
      </div>
      <div>
        <dt>niveau</dt>
        <dd>{{ state?.level.number ?? 1 }}</dd>
      </div>
      <div>
        <dt>{{ wordCount > 1 ? 'mots dits' : 'mot dit' }}</dt>
        <dd>{{ wordCount }}</dd>
      </div>
    </dl>

    <section aria-labelledby="h-passport">
      <h2 id="h-passport">Passeport</h2>
      <PassportPage v-if="stamps.length" label="Tampons obtenus">
        <PassportStamp
          v-for="stamp in stamps"
          :key="stamp.id"
          :title="stamp.title"
          :lines="stamp.lines"
          :tone="stamp.tone"
          :tilt="stamp.tilt"
          size="s"
        />
      </PassportPage>
      <p v-else class="empty">Ton passeport est vierge : dis ton premier mot pour le tamponner.</p>
      <details v-if="locked.length" class="locked">
        <summary>{{ plural(locked.length, 'tampon') }} à obtenir</summary>
        <ul>
          <li v-for="badge in locked" :key="badge.id">
            <strong>{{ badge.stamp }}</strong> {{ badge.how }}
          </li>
        </ul>
      </details>
    </section>

    <section id="recompenses" aria-labelledby="h-rewards">
      <h2 id="h-rewards">Récompenses réelles</h2>
      <RewardList
        v-if="rewards?.length"
        :rewards="rewards"
        :xp="state?.xp.total ?? 0"
        :fresh="fresh"
        @claim="claim"
      />
      <p v-else class="empty">
        Fixez-vous une récompense à deux, une soirée resto à 1000 XP par exemple.
        <RouterLink :to="{ name: 'settings' }">Ajouter une récompense</RouterLink>
      </p>
    </section>

    <section aria-labelledby="h-words">
      <h2 id="h-words">Mots par boîte</h2>
      <LeitnerBoxes :words="state?.words ?? {}" :today="state?.today ?? ''" />
    </section>

    <section v-if="state" aria-labelledby="h-streak">
      <h2 id="h-streak">Série</h2>
      <StreakCalendar :streak="state.streak" :today="state.today" />
    </section>

    <section v-if="sprints.length || quests.length" aria-labelledby="h-bonus">
      <h2 id="h-bonus">Records et quêtes</h2>
      <ul class="lines">
        <li v-for="sprint in sprints" :key="sprint.key">
          <span
            ><span lang="en">{{ sprint.en }}</span
            ><small>{{ sprint.theme }}, le {{ shortDate(sprint.on) }}</small></span
          >
          <b>{{ sprint.seconds }} s</b>
        </li>
        <li v-for="quest in quests" :key="quest.key">
          <span
            >{{ quest.title
            }}<small v-for="ending in quest.found" :key="ending">{{ ending }}</small></span
          >
          <b>{{ quest.found.length }}/{{ quest.total }} fins</b>
        </li>
      </ul>
    </section>

    <section aria-labelledby="h-export">
      <h2 id="h-export">Sauvegarde</h2>
      <p class="empty">
        Télécharge ta progression (toutes tes actions et ton profil) dans un fichier JSON.
      </p>
      <BpButton variant="ghost" block @click="exportProgress">Exporter ma progression</BpButton>
    </section>
  </div>
</template>

<style scoped>
.body {
  padding: 4px var(--gutter) 24px;
  display: flex;
  flex-direction: column;
  gap: 26px;
}

h2 {
  font-size: 24px;
  margin-bottom: 10px;
}

.stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin: 0;
}

.stats div {
  display: flex;
  flex-direction: column-reverse;
  border-radius: var(--r-m);
  border: 2px solid var(--line);
  padding: 12px;
  text-align: center;
}

.stats dd {
  margin: 0;
  font-family: var(--f-display);
  font-weight: 800;
  font-size: 34px;
  line-height: 1;
}

.stats dt {
  font-size: 13px;
  color: var(--muted);
  font-weight: 600;
}

.empty {
  margin: 0 0 10px;
  color: var(--muted);
}

.empty a {
  font-weight: 700;
  color: var(--lagoon);
}

.locked {
  margin-top: 10px;
}

.locked summary {
  min-height: var(--tap);
  display: flex;
  align-items: center;
  font-weight: 700;
  color: var(--lagoon);
  cursor: pointer;
}

.locked ul {
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 15px;
}

.locked li {
  padding: 8px 0;
  border-bottom: 1px dashed var(--line);
  color: var(--muted);
}

.locked strong {
  color: var(--ink);
  margin-right: 6px;
}

.lines {
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 15px;
}

.lines li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 8px 0;
  border-bottom: 1px dashed var(--line);
  font-weight: 600;
}

.lines li > span {
  flex: 1;
}

.lines small {
  display: block;
  color: var(--muted);
  font-weight: 400;
  font-size: 13px;
}

.lines b {
  font-family: var(--f-display);
  font-size: 20px;
  color: var(--lagoon);
  white-space: nowrap;
}
</style>
