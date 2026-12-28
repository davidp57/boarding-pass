<script setup lang="ts">
// Parcours d'accueil d'un compte neuf (BIZ-045), en quatre étapes : le prénom et l'accord des
// titres, le niveau, un à trois thèmes, puis l'essai du micro. « Embarquer » ouvre la première
// séance. Le routeur y mène tant que le profil n'a jamais été modifié (`profile.untouched`).
// Chaque étape remplit le profil par `save`, comme les réglages, sans attendre le réseau ; seule la
// première écriture relit d'abord le profil (`stillNew`).
// L'étape vit dans l'adresse (`?etape=2`) : le bouton retour du téléphone revient d'une étape.
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { themeDepartures } from '@/components/themes/departures'
import {
  BpButton,
  DepartureBoard,
  IconButton,
  ScreenHeader,
  SegmentedControl,
  StepsBar,
  TextField,
  toast,
  type SegmentOption,
} from '@/components/ui'
import { useMicHold } from '@/components/voice'
import { themes } from '@/content/themes'
import type { Genre } from '@/core/state'
import type { Level } from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import { useProfileStore, type ProfileChanges } from '@/stores/profile'

import MicStep from './welcome/MicStep.vue'

const STEPS = 4
const MAX_THEMES = 3

const GENRES: SegmentOption<Genre>[] = [
  { value: 'f', label: 'Au féminin' },
  { value: 'm', label: 'Au masculin' },
  { value: 'neutre', label: 'Neutre' },
]
const LEVELS: { value: Level; label: string; en: string; fr: string }[] = [
  {
    value: 'beginner',
    label: 'Débutant',
    en: "I'd like a coffee, please.",
    fr: "Je voudrais un café, s'il vous plaît.",
  },
  {
    value: 'intermediate',
    label: 'Intermédiaire',
    en: 'How long does it take to get there?',
    fr: 'Combien de temps faut-il pour y aller ?',
  },
  {
    value: 'advanced',
    label: 'Avancé',
    en: 'I was about to leave when it started pouring.',
    fr: "J'allais partir quand il s'est mis à pleuvoir à verse.",
  },
]

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const store = useProfileStore()

const step = computed(() => {
  const asked = Number(route.query.etape)
  return Number.isInteger(asked) && asked >= 1 && asked <= STEPS ? asked : 1
})

const displayName = ref(store.profile?.displayName ?? '')
const genre = ref<Genre>(store.profile?.genre ?? 'neutre')
const level = ref<Level>(store.profile?.level ?? 'beginner')
const picked = ref<string[]>([...(store.profile?.activeThemes ?? [])])

const departures = computed(() => themeDepartures(themes, picked.value))
function toggleTheme(id: string): void {
  if (picked.value.includes(id)) picked.value = picked.value.filter((t) => t !== id)
  else if (picked.value.length < MAX_THEMES) picked.value = [...picked.value, id]
  else toast('Trois thèmes, c’est assez pour commencer.', { tone: 'info' })
}

/** Ce que l'étape affichée écrit dans le profil. */
function changes(): ProfileChanges {
  switch (step.value) {
    case 1:
      return { displayName: displayName.value.trim(), genre: genre.value }
    case 2:
      return { level: level.value }
    case 3:
      return { activeThemes: picked.value }
    default:
      return {}
  }
}

/** Attente maximale de la relecture du profil avant la première écriture. */
const RECHECK_MS = 2000
const checking = ref(false)

/**
 * Avant la première écriture, relit le profil : le parcours a pu rester ouvert pendant que le
 * compte se réglait sur un autre appareil, et `save` enverrait un profil vide par-dessus. Hors
 * ligne ou sans réponse, le parcours continue.
 */
async function stillNew(): Promise<boolean> {
  if (!store.untouched) return true
  checking.value = true
  await Promise.race([
    store.refresh().catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, RECHECK_MS)),
  ])
  checking.value = false
  if (store.untouched) return true
  await router.replace({ name: 'home' })
  return false
}

/** Le profil change tout de suite sur l'appareil ; l'envoi au serveur suit de son côté. */
function saveStep(): void {
  store.save(changes()).catch(() => {
    toast("Ce choix n'a pas pu être enregistré. Tu le retrouveras dans les réglages.", {
      tone: 'bad',
    })
  })
}

const ready = computed(() => step.value !== 3 || picked.value.length > 0)

async function next(): Promise<void> {
  if (!ready.value || checking.value || !(await stillNew())) return
  saveStep()
  if (step.value < STEPS) void router.push({ name: 'welcome', query: { etape: step.value + 1 } })
  else void router.replace({ name: 'session' })
}

/** « Plus tard » : garde l'étape en cours, et le parcours ne revient plus. */
async function later(): Promise<void> {
  if (checking.value || !(await stillNew())) return
  saveStep()
  void router.replace({ name: 'home' })
}

// Le micro de l'essai reste ouvert d'une tentative à l'autre, comme dans une séance
useMicHold(() => step.value === STEPS)

// À chaque étape, le lecteur d'écran repart du titre
const heading = ref<HTMLElement | null>(null)
watch(step, async () => {
  await nextTick()
  heading.value?.focus({ preventScroll: true })
})
</script>

<template>
  <ScreenHeader>
    <IconButton v-if="step > 1" icon="back" label="Étape précédente" @click="router.back()" />
    <StepsBar :total="STEPS" :current="step" />
    <template #actions>
      <BpButton variant="link" @click="later">Plus tard</BpButton>
    </template>
  </ScreenHeader>

  <form class="body" novalidate @submit.prevent="next">
    <template v-if="step === 1">
      <h1 ref="heading" tabindex="-1">Bienvenue à bord&nbsp;!</h1>
      <p class="lead">Quatre petites étapes, et ta première séance commence.</p>
      <TextField
        v-model="displayName"
        label="Ton prénom dans l'app"
        autocomplete="nickname"
        :hint="`Facultatif : sans prénom, je t'appelle ${auth.account?.username ?? ''}.`"
        :maxlength="40"
      />
      <div class="setting">
        <p class="label">Accord des titres</p>
        <p class="lead">Voyageuse, Voyageur ou Voyageur·se : à toi de choisir.</p>
        <SegmentedControl v-model="genre" label="Accord des titres" :options="GENRES" />
      </div>
    </template>

    <template v-else-if="step === 2">
      <h1 ref="heading" tabindex="-1">Ton niveau</h1>
      <p class="lead">Quelle phrase pourrais-tu dire ? Tu peux changer quand tu veux.</p>
      <div class="levels" role="group" aria-label="Niveau d'anglais">
        <button
          v-for="option in LEVELS"
          :key="option.value"
          type="button"
          class="level"
          :aria-pressed="level === option.value"
          @click="level = option.value"
        >
          <strong>{{ option.label }}</strong>
          <span lang="en">{{ option.en }}</span>
          <small>{{ option.fr }}</small>
        </button>
      </div>
    </template>

    <template v-else-if="step === 3">
      <h1 ref="heading" tabindex="-1">Tes destinations</h1>
      <p class="lead">Mets un à trois thèmes à bord : tes séances piocheront dedans.</p>
      <DepartureBoard :rows="departures" @toggle="toggleTheme" />
    </template>

    <template v-else>
      <h1 ref="heading" tabindex="-1">Ton micro</h1>
      <p class="lead">Ici, on apprend en parlant : l'app écoute tes phrases et te répond.</p>
      <MicStep />
    </template>

    <div class="thumb-foot">
      <BpButton type="submit" :disabled="!ready" :loading="checking">{{
        step === STEPS ? 'Embarquer' : 'Continuer'
      }}</BpButton>
    </div>
  </form>
</template>

<style scoped>
.body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 4px var(--gutter) 0;
}

h1 {
  font-size: var(--text-34);
}

/* Focus posé par le parcours, pas par l'apprenant : rien à entourer */
h1:focus {
  outline: none;
}

.lead {
  color: var(--muted);
}

.setting {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.label {
  font-weight: 700;
  font-size: var(--text-15);
}

.levels {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.level {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 12px 14px;
  border: 2px solid var(--line);
  border-radius: var(--r-m);
  background: transparent;
  text-align: start;
}

.level[aria-pressed='true'] {
  border-color: var(--visa);
  background: color-mix(in srgb, var(--visa) 10%, transparent);
}

.level strong {
  font-family: var(--f-display);
  font-size: var(--text-22);
  line-height: 1.1;
}

.level span {
  font-weight: 700;
}

.level small {
  color: var(--muted);
  font-size: var(--text-14);
}
</style>
