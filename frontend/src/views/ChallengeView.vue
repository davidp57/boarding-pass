<script setup lang="ts">
// Défi à deux, côté partenaire : une question à la fois, lue en anglais. La traduction et les
// aides de réponse restent cachées jusqu'à ce que le partenaire les dévoile. « Réussi » passe à
// la suivante, « Encore » remet la question en fin de file. À la fin, `challenge_completed`
// s'enregistre une fois ; le jeu ne le compte qu'une fois par thème et par jour.
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'

import {
  answered,
  isDone,
  retry,
  startRound,
  succeed,
  type Round,
} from '@/components/challenge/challenge'
import BpButton from '@/components/ui/BpButton.vue'
import { celebrate } from '@/components/ui/confetti'
import LoadState from '@/components/ui/LoadState.vue'
import { useSounds } from '@/components/ui/sounds'
import ScreenHeader from '@/components/ui/ScreenHeader.vue'
import StepsBar from '@/components/ui/StepsBar.vue'
import { toast } from '@/components/ui/toasts'
import SpeakButton from '@/components/voice/SpeakButton.vue'
import { useRouteTheme } from '@/components/themes/useRouteTheme'
import { accorder } from '@/core/state'
import { useGameStore } from '@/stores/game'
import { useProfileStore } from '@/stores/profile'

const { content, theme: routeTheme } = useRouteTheme({ freeze: true })
const { status: contentStatus, retry: retryContent } = content
const game = useGameStore()
const profile = useProfileStore()
const sounds = useSounds()

// Un thème sans question n'a pas de défi à jouer : même écran qu'un thème inconnu
const theme = computed(() => {
  const found = routeTheme.value
  return found && found.challenge.length > 0 ? found : undefined
})
const round = ref<Round | null>(theme.value ? startRound(theme.value.challenge) : null)
const revealed = ref(false)
const saving = ref(false)
const saveFailed = ref(false)

const genre = computed(() => profile.profile?.genre ?? 'neutre')
const question = computed(() => round.value?.queue[0] ?? null)
const finished = computed(() => round.value !== null && isDone(round.value))

function next(update: (r: Round) => Round, sound: 'ok' | 'retry'): void {
  if (!round.value) return
  sounds.play(sound)
  round.value = update(round.value)
  revealed.value = false
  if (isDone(round.value)) void complete()
}

async function complete(): Promise<void> {
  if (!theme.value || saving.value) return
  saving.value = true
  saveFailed.value = false
  try {
    await game.record('challenge_completed', { themeId: theme.value.id })
    celebrate('big')
  } catch {
    saveFailed.value = true
    toast("Le défi n'a pas pu être enregistré.", { tone: 'bad' })
  } finally {
    saving.value = false
  }
}

// Même composant réutilisé pour un autre thème (changement de route) : nouvelle manche
watch(theme, replay)

function replay(): void {
  if (!theme.value) return
  round.value = startRound(theme.value.challenge)
  revealed.value = false
  saveFailed.value = false
}
</script>

<template>
  <ScreenHeader :back="{ name: 'duo' }" backLabel="Quitter le défi">
    <StepsBar v-if="round && !finished" :total="round.total" :current="answered(round) + 1" />
    <h1 v-else-if="theme">{{ theme.title }}</h1>
  </ScreenHeader>

  <div v-if="contentStatus !== 'ready'" class="body">
    <LoadState :failed="contentStatus === 'failed'" :retry="retryContent" />
  </div>

  <div v-else-if="!theme" class="body">
    <p>Ce thème n'existe pas (ou plus).</p>
    <BpButton :to="{ name: 'duo' }">Choisir un thème</BpButton>
  </div>

  <div v-else-if="question" class="body" data-testid="question">
    <p class="role">Pose la question à voix haute, ou fais-la écouter.</p>
    <div class="card">
      <p class="en" lang="en">{{ question.en }}</p>
      <SpeakButton :key="question.en" :text="question.en" variant="tile" />
    </div>

    <div v-if="revealed" class="help" data-testid="help">
      <p class="fr">{{ accorder(question.fr, genre) }}</p>
      <ul v-if="question.hints?.length" class="hints" lang="en">
        <li v-for="hint in question.hints" :key="hint">{{ hint }}</li>
      </ul>
    </div>
    <BpButton v-else variant="ghost" @click="revealed = true">
      Voir la traduction et les aides
    </BpButton>

    <div class="verdict">
      <BpButton variant="ghost" @click="next(retry, 'retry')">Encore</BpButton>
      <BpButton @click="next(succeed, 'ok')">Réussi</BpButton>
    </div>
  </div>

  <div v-else-if="round" class="body end" data-testid="end">
    <p class="role">Défi terminé</p>
    <p class="score">
      <strong>{{ round.first }}</strong
      >/{{ round.total }}
    </p>
    <p class="muted">
      {{
        round.first === round.total
          ? 'Toutes les questions du premier coup.'
          : 'réussies du premier coup.'
      }}
    </p>
    <BpButton v-if="saveFailed" :loading="saving" @click="complete"
      >Réessayer l'enregistrement</BpButton
    >
    <BpButton variant="ghost" @click="replay">Rejouer</BpButton>
    <BpButton variant="ghost" :to="{ name: 'duo' }">Autre thème</BpButton>
    <RouterLink class="sheet-link" :to="{ name: 'sheet', params: { themeId: theme.id } }">
      Voir la fiche conversation
    </RouterLink>
  </div>
</template>

<style scoped>
.body {
  padding: 4px var(--gutter) var(--gutter);
  display: grid;
  gap: var(--gap);
  align-content: start;
}

.role {
  color: var(--muted);
  font-weight: 600;
}

.card {
  background: var(--surface);
  box-shadow: var(--shadow-ticket);
  border-radius: var(--r-l);
  padding: 28px 22px;
  display: grid;
  gap: 18px;
  justify-items: stretch;
}

.en {
  font-family: var(--f-display);
  font-size: var(--text-38);
  line-height: 1.1;
  font-weight: 700;
}

.help {
  background: var(--sunk);
  border-radius: var(--r-m);
  padding: 14px 16px;
  display: grid;
  gap: 8px;
}

.fr {
  font-weight: 700;
}

.hints {
  margin: 0;
  padding-left: 1.2em;
  color: var(--muted);
}

.verdict {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--gap-s);
  margin-top: 8px;
}

.end {
  text-align: center;
  justify-items: stretch;
}

.score {
  font-family: var(--f-display);
  font-size: var(--text-88);
  line-height: 1;
}

.score strong {
  color: var(--tangerine-ink);
}

.muted {
  color: var(--muted);
}

.sheet-link {
  color: var(--lagoon);
  font-weight: 700;
}
</style>
