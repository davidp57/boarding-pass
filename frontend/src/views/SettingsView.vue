<script setup lang="ts">
// Réglages du profil. Chaque changement s'enregistre tout de suite sur l'appareil et part au
// serveur dès que possible (`useProfileStore().save`) : pas de bouton « Enregistrer ».
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import StorageUsage from '@/components/settings/StorageUsage.vue'
import { themeDepartures } from '@/components/themes/departures'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import BpButton from '@/components/ui/BpButton.vue'
import BpCard from '@/components/ui/BpCard.vue'
import DepartureBoard from '@/components/ui/DepartureBoard.vue'
import IconButton from '@/components/ui/IconButton.vue'
import ScreenHeader from '@/components/ui/ScreenHeader.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import SwitchToggle from '@/components/ui/SwitchToggle.vue'
import TextField from '@/components/ui/TextField.vue'
import { toast } from '@/components/ui/toasts'
import type { SegmentOption } from '@/components/ui/types'
import SpeakButton from '@/components/voice/SpeakButton.vue'
import { themes } from '@/content/themes'
import { FLIGHTS, resolveFlight } from '@/core/callsign'
import { resolveStrictness, type PronunciationSetting, type Strictness } from '@/core/match'
import type { Genre } from '@/core/state'
import { NetworkError, type Level, type Profile, type Voice } from '@/services/api'
import { canInstall, installed, isIos, promptInstall } from '@/services/pwa/install'
import { applyUpdate, updateAvailable } from '@/services/pwa/register'
import { uuidv4 } from '@/services/sync/ids'
import { VERSION_LABEL } from '@/services/version'
import { detectVoiceSupport } from '@/services/voice/asr'
import { activeStrategy, getAsrMode, setAsrMode, type AsrMode } from '@/services/voice/strategy'
import { useAuthStore } from '@/stores/auth'
import { useProfileStore, type ProfileChanges } from '@/stores/profile'

const auth = useAuthStore()
const store = useProfileStore()
const router = useRouter()
const profile = computed(() => store.profile)
const version = VERSION_LABEL

const GENRES: SegmentOption<Genre>[] = [
  { value: 'f', label: 'Au féminin' },
  { value: 'm', label: 'Au masculin' },
  { value: 'neutre', label: 'Neutre' },
]
const VOICES: SegmentOption<Voice>[] = [
  { value: 'en-US', label: 'Américaine' },
  { value: 'en-GB', label: 'Britannique' },
]
const SPEEDS: SegmentOption<'normal' | 'slow'>[] = [
  { value: 'normal', label: 'Normale' },
  { value: 'slow', label: 'Lente' },
]
const ASR_MODES: SegmentOption<AsrMode>[] = [
  { value: 'auto', label: 'Automatique' },
  { value: 'browser', label: 'Navigateur' },
  { value: 'server', label: 'Serveur' },
]
const PRONUNCIATIONS: SegmentOption<PronunciationSetting>[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'lenient', label: 'Souple' },
  { value: 'normal', label: 'Normale' },
  { value: 'strict', label: 'Stricte' },
]
const STRICTNESS_NAMES: Record<Strictness, string> = {
  lenient: 'souple',
  normal: 'normale',
  strict: 'stricte',
}
const LEVELS: SegmentOption<Level>[] = [
  { value: 'beginner', label: 'Débutant' },
  { value: 'intermediate', label: 'Intermédiaire' },
  { value: 'advanced', label: 'Avancé' },
]

async function save(changes: ProfileChanges): Promise<void> {
  try {
    await store.save(changes)
  } catch {
    toast("Ce réglage n'a pas pu être enregistré. Réessaie.", { tone: 'bad' })
  }
}

// Champs liés au profil : lire la valeur du profil, écrire par `save`
function bind<K extends keyof ProfileChanges>(key: K, fallback: Profile[K]) {
  return computed<Profile[K]>({
    get: () => (profile.value?.[key] as Profile[K] | undefined) ?? fallback,
    set: (value) => void save({ [key]: value } as ProfileChanges),
  })
}

const genre = bind('genre', 'neutre')
const voice = bind('voice', 'en-US')
const level = bind('level', 'beginner')
const sounds = bind('soundsEnabled', true)
const pronunciation = bind('pronunciation', 'auto')
const pronunciationHint = computed(() => {
  const name = STRICTNESS_NAMES[resolveStrictness(pronunciation.value, level.value)]
  return pronunciation.value === 'auto'
    ? `Selon ton niveau : ${name}. Un mot un peu écorché passe quand même, et je te le montre.`
    : `Exigence ${name}, quel que soit ton niveau.`
})
// Pas `bind` : une patrouille retirée de la liste s'affiche sous celle qui la remplace
const callsign = computed<string>({
  get: () => resolveFlight(profile.value?.callsign).id,
  set: (value) => void save({ callsign: value }),
})
const callsignName = computed(() => resolveFlight(profile.value?.callsign).name)
const CALLSIGNS: SegmentOption<string>[] = FLIGHTS.map(({ id, name }) => ({
  value: id,
  label: name,
}))
const speed = computed<'normal' | 'slow'>({
  get: () => (profile.value?.slowSpeech ? 'slow' : 'normal'),
  set: (value) => void save({ slowSpeech: value === 'slow' }),
})

// Reconnaissance de la voix : réglage de cet appareil, pas du profil (il dépend du navigateur)
const asrMode = ref<AsrMode>(getAsrMode())
watch(asrMode, (mode) => {
  setAsrMode(mode)
  detectVoiceSupport()
})
const asrHint = computed(() => {
  switch (activeStrategy(asrMode.value)) {
    case 'server':
      return "Ici, ta phrase part au serveur de Boarding Pass, qui l'écoute puis l'oublie."
    case 'browser':
      return 'Ici, ton navigateur écoute ta phrase lui-même.'
    default:
      return "Ce navigateur ne sait pas écouter : tu diras « Je l'ai dit »."
  }
})

const displayName = ref('')
watch(
  () => profile.value?.displayName,
  (value) => (displayName.value = value ?? ''),
  { immediate: true },
)
function saveName(): void {
  const name = displayName.value.trim()
  if (profile.value && name !== profile.value.displayName) void save({ displayName: name })
}

const departures = computed(() => themeDepartures(themes, profile.value?.activeThemes ?? []))
function toggleTheme(id: string): void {
  const active = profile.value?.activeThemes ?? []
  if (active.includes(id) && active.length === 1) {
    toast('Garde au moins un thème à bord.', { tone: 'info' })
    return
  }
  void save({
    activeThemes: active.includes(id) ? active.filter((t) => t !== id) : [...active, id],
  })
}
const activeCount = computed(() => profile.value?.activeThemes.length ?? 0)

// Récompenses réelles
const rewards = computed(() => [...(profile.value?.rewards ?? [])].sort((a, b) => a.xp - b.xp))
const rewardSheet = ref(false)
const rewardLabel = ref('')
const rewardXp = ref('')
const rewardXpValue = computed(() => Number.parseInt(rewardXp.value, 10))
const rewardReady = computed(
  () =>
    rewardLabel.value.trim().length > 0 &&
    Number.isInteger(rewardXpValue.value) &&
    rewardXpValue.value > 0,
)
function openReward(): void {
  rewardLabel.value = ''
  rewardXp.value = ''
  rewardSheet.value = true
}
async function addReward(): Promise<void> {
  if (!rewardReady.value) return
  const reward = { id: uuidv4(), label: rewardLabel.value.trim(), xp: rewardXpValue.value }
  await save({ rewards: [...(profile.value?.rewards ?? []), reward] })
  rewardSheet.value = false
}
function removeReward(id: string): void {
  void save({ rewards: (profile.value?.rewards ?? []).filter((r) => r.id !== id) })
}

// App
const ios = isIos()
async function install(): Promise<void> {
  if (await promptInstall()) toast("Boarding Pass est sur ton écran d'accueil.", { tone: 'ok' })
}

const leaving = ref(false)
async function logout(): Promise<void> {
  leaving.value = true
  try {
    await auth.logout()
    await router.replace({ name: 'login' })
  } catch (error) {
    toast(
      error instanceof NetworkError
        ? 'La déconnexion demande le réseau. Réessaie une fois en ligne.'
        : 'La déconnexion a échoué. Réessaie.',
      { tone: 'bad' },
    )
  } finally {
    leaving.value = false
  }
}
</script>

<template>
  <ScreenHeader title="Réglages" :back="{ name: 'home' }" back-label="Retour à l'accueil">
    <template v-if="auth.isAdmin" #actions>
      <IconButton icon="duo" label="Gérer les comptes" :to="{ name: 'admin' }" />
    </template>
  </ScreenHeader>

  <p v-if="!profile" class="body muted">Chargement du profil…</p>
  <div v-else class="body">
    <section aria-labelledby="s-me">
      <h2 id="s-me">Toi</h2>
      <TextField
        v-model="displayName"
        label="Ton prénom dans l'app"
        autocomplete="nickname"
        :maxlength="40"
        @focusout="saveName"
      />
      <div class="setting">
        <p class="label">Accord des titres</p>
        <p class="hint">Voyageuse, Voyageur ou Voyageur·se : à toi de choisir.</p>
        <SegmentedControl v-model="genre" label="Accord des titres" :options="GENRES" />
      </div>
      <div class="setting">
        <p class="label">Niveau d'anglais</p>
        <SegmentedControl v-model="level" label="Niveau d'anglais" :options="LEVELS" />
      </div>
      <div class="setting">
        <p class="label">Exigence de prononciation</p>
        <p class="hint">{{ pronunciationHint }}</p>
        <SegmentedControl
          v-model="pronunciation"
          label="Exigence de prononciation"
          :options="PRONUNCIATIONS"
        />
      </div>
      <div id="indicatif" class="setting">
        <p class="label">Ton indicatif à la radio</p>
        <p class="hint">
          Dans le thème Pilote de chasse, tu es
          <span lang="en">{{ callsignName }} one</span> et ton ailier
          <span lang="en">{{ callsignName }} two</span>.
        </p>
        <SegmentedControl
          v-model="callsign"
          label="Ton indicatif à la radio"
          :options="CALLSIGNS"
        />
      </div>
    </section>

    <section aria-labelledby="s-voice">
      <h2 id="s-voice">Voix et sons</h2>
      <div class="setting">
        <p class="label">Accent de la voix</p>
        <SegmentedControl v-model="voice" label="Accent de la voix" :options="VOICES" />
      </div>
      <div class="setting">
        <p class="label">Vitesse de lecture</p>
        <SegmentedControl v-model="speed" label="Vitesse de lecture" :options="SPEEDS" />
      </div>
      <SpeakButton
        text="Hello! Welcome aboard."
        variant="pill"
        label="Essayer la voix"
        class="try"
      />
      <div class="setting">
        <p class="label">Reconnaissance de la voix</p>
        <p class="hint">{{ asrHint }}</p>
        <SegmentedControl
          v-model="asrMode"
          label="Reconnaissance de la voix"
          :options="ASR_MODES"
        />
      </div>
      <SwitchToggle
        v-model="sounds"
        label="Sons du jeu"
        hint="Petits bruitages quand tu réussis."
      />
    </section>

    <section aria-labelledby="s-themes">
      <h2 id="s-themes">Thèmes actifs</h2>
      <p class="hint">
        Touche une ligne pour la mettre à bord ou la retirer. {{ activeCount }} thème{{
          activeCount > 1 ? 's' : ''
        }}
        à bord.
      </p>
      <DepartureBoard :rows="departures" @toggle="toggleTheme" />
    </section>

    <section aria-labelledby="s-rewards">
      <h2 id="s-rewards">Récompenses réelles</h2>
      <p class="hint">Une vraie récompense à débloquer avec ton XP : un resto, un ciné…</p>
      <ul v-if="rewards.length" class="rewards">
        <li v-for="reward in rewards" :key="reward.id">
          <span class="xp">{{ reward.xp }} XP</span>
          <span class="what">{{ reward.label }}</span>
          <IconButton
            icon="close"
            :label="`Retirer la récompense ${reward.label}`"
            @click="removeReward(reward.id)"
          />
        </li>
      </ul>
      <BpButton variant="ghost" block @click="openReward">Ajouter une récompense</BpButton>
    </section>

    <section aria-labelledby="s-app">
      <h2 id="s-app">L'app</h2>
      <BpCard v-if="updateAvailable" tone="sunk" class="stack">
        <p>Une nouvelle version est prête.</p>
        <BpButton variant="sun" @click="applyUpdate">Mettre à jour maintenant</BpButton>
      </BpCard>
      <BpButton v-if="canInstall" variant="ghost" block @click="install">
        Installer Boarding Pass sur ce téléphone
      </BpButton>
      <p v-else-if="ios && !installed" class="hint">
        Pour l'installer : bouton « Partager » de Safari, puis « Sur l'écran d'accueil ».
      </p>
      <StorageUsage />
      <BpButton v-if="auth.isAdmin" variant="ghost" block :to="{ name: 'admin' }">
        Gérer les comptes
      </BpButton>
      <BpButton v-if="auth.isAdmin" variant="ghost" block :to="{ name: 'showcase' }">
        Vitrine du design system
      </BpButton>
      <BpButton v-if="auth.isAdmin" variant="ghost" block :to="{ name: 'listen' }">
        Écoute des voix
      </BpButton>
      <BpButton variant="ghost" block :loading="leaving" @click="logout">Me déconnecter</BpButton>
      <p class="hint version">
        Connecté en tant que {{ auth.account?.username }}. Version {{ version }}.
      </p>
    </section>
  </div>

  <BottomSheet v-model:open="rewardSheet" title="Nouvelle récompense">
    <form class="stack" @submit.prevent="addReward">
      <TextField v-model="rewardLabel" label="Récompense" :maxlength="80" required />
      <TextField
        v-model="rewardXp"
        label="XP à atteindre"
        type="number"
        inputmode="numeric"
        hint="Une séance rapporte environ 50 à 80 XP."
        required
      />
      <BpButton type="submit" :disabled="!rewardReady">Ajouter</BpButton>
    </form>
  </BottomSheet>
</template>

<style scoped>
.body {
  padding: 4px var(--gutter) calc(var(--gutter) * 2);
  display: flex;
  flex-direction: column;
  gap: 28px;
}

.muted {
  color: var(--muted);
}

section {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

h2 {
  font-size: 26px;
}

.setting {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.label {
  font-weight: 700;
  font-size: 15px;
}

.hint {
  color: var(--muted);
  font-size: 14px;
}

.body .try {
  align-self: flex-start;
  background: var(--sunk);
}

.rewards {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.rewards li {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 6px 6px 6px 14px;
  border-radius: var(--r-m);
  background: var(--sunk);
}

.rewards .xp {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: 22px;
  color: var(--lagoon);
  white-space: nowrap;
}

.rewards .what {
  flex: 1;
  font-weight: 600;
}

.rewards :deep(.icon-btn) {
  background: transparent;
}

.stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.version {
  text-align: center;
}
</style>
