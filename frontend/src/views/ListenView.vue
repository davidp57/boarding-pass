<script setup lang="ts">
// Page d'écoute des fichiers audio (réservée à l'admin) : chaque texte anglais du catalogue avec
// son fichier, pour repérer un mot mal prononcé. Rien ne se lance seul : chaque lecteur attend
// un geste. Un mot raté d'un thème se corrige par `speechFixes` (docs/architecture.md) ; le
// dictionnaire n'a pas encore de correction.
import { computed, onMounted, ref } from 'vue'

import BpCard from '@/components/ui/BpCard.vue'
import LoadState from '@/components/ui/LoadState.vue'
import ScreenHeader from '@/components/ui/ScreenHeader.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import TextField from '@/components/ui/TextField.vue'
import { useThemeContent } from '@/components/themes/useThemeContent'
import { dictionaryWords, loadDictionary } from '@/content/dictionary'
import { getThemeFile, themes, usesCallsign } from '@/content/themes'
import { FLIGHTS, resolveFlight } from '@/core/callsign'
import { DICTIONARY_ID, DICTIONARY_TITLE } from '@/core/dictionary'
import {
  audioUrl,
  hasAudioIndex,
  loadVocabularyAudioIndex,
  themeSpeechKeys,
} from '@/services/voice/audio'
import type { VoiceAccent } from '@/services/voice/tts'
import { useProfileStore } from '@/stores/profile'

const accent = ref<VoiceAccent>('en-US')
// Un seul indicatif à la fois : neuf patrouilles d'un coup noieraient la liste
const callsign = ref(resolveFlight(useProfileStore().profile?.callsign).id)
const callsigns = FLIGHTS.map(({ id, name }) => ({ value: id, label: name }))
const withCallsign = themes.filter((theme) => usesCallsign(theme.id)).map((theme) => theme.title)
const filter = ref('')
const audio = hasAudioIndex()
const { status: contentStatus, retry: retryContent } = useThemeContent(() =>
  themes.map((theme) => theme.id),
)
// Les index ne sont pas réactifs, et Progrès peut avoir chargé les mots sans leur index audio :
// la section du dictionnaire attend donc que les deux soient là
const dictionaryReady = ref(false)

onMounted(async () => {
  await loadVocabularyAudioIndex()
  try {
    await loadDictionary()
    dictionaryReady.value = true
  } catch (error) {
    console.warn('Dictionnaire non chargé', error)
  }
})

interface Row {
  text: string
  url: string | null
}

const sections = computed(() => {
  // Chaque thème arrive avec l'index de ses fichiers
  if (!audio || contentStatus.value !== 'ready') return []
  const needle = filter.value.trim().toLowerCase()
  return [
    ...themes.map((theme) => ({
      id: theme.id,
      title: `${theme.emoji} ${theme.title}`,
      texts: themeSpeechKeys(getThemeFile(theme.id, { callsign: callsign.value })),
    })),
    {
      id: DICTIONARY_ID,
      title: `📖 ${DICTIONARY_TITLE}`,
      texts: themeSpeechKeys(dictionaryReady.value ? (dictionaryWords.value ?? []) : []),
    },
  ]
    .map(({ id, title, texts }) => {
      const rows: Row[] = texts
        .filter((text) => !needle || text.toLowerCase().includes(needle))
        .map((text) => ({ text, url: audioUrl(text, accent.value) }))
      return { id, title, rows }
    })
    .filter((section) => section.rows.length > 0)
})

const total = computed(() => sections.value.reduce((n, s) => n + s.rows.length, 0))
const missing = computed(() =>
  sections.value.reduce((n, s) => n + s.rows.filter((r) => !r.url).length, 0),
)
</script>

<template>
  <div class="listen">
    <ScreenHeader
      title="Écoute des voix"
      :back="{ name: 'settings-account' }"
      back-label="Retour aux réglages"
    />
    <div class="body">
      <BpCard tone="sunk" class="howto">
        <p>
          Chaque texte anglais des thèmes et du dictionnaire, avec le fichier audio généré par
          Kokoro. Un mot de thème mal prononcé se corrige par <code>speechFixes</code>, puis en
          relançant <code>scripts/generate_audio.py</code>.
        </p>
      </BpCard>
      <SegmentedControl
        v-model="accent"
        label="Accent"
        :options="[
          { value: 'en-US', label: 'Américain' },
          { value: 'en-GB', label: 'Britannique' },
        ]"
      />
      <template v-if="withCallsign.length">
        <p class="note">Indicatif, pour {{ withCallsign.join(', ') }} :</p>
        <SegmentedControl v-model="callsign" label="Indicatif" :options="callsigns" />
      </template>
      <TextField v-model="filter" label="Filtrer les textes" />
      <LoadState
        v-if="contentStatus !== 'ready'"
        :failed="contentStatus === 'failed'"
        :retry="retryContent"
      />
      <p v-else-if="!audio" class="note">
        Aucun index de fichiers audio : l'app lit avec la voix du navigateur.
      </p>
      <p v-else class="note" aria-live="polite">
        {{ total }} textes<template v-if="missing > 0">, dont {{ missing }} sans fichier</template>.
      </p>

      <section v-for="section in sections" :key="section.id" class="theme">
        <h2>{{ section.title }}</h2>
        <ul>
          <li v-for="row in section.rows" :key="row.text" class="row">
            <span class="text" lang="en">{{ row.text }}</span>
            <audio
              v-if="row.url"
              :key="row.url"
              :src="row.url"
              controls
              preload="none"
              :aria-label="`Écouter : ${row.text}`"
            />
            <span v-else class="none">Pas de fichier</span>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>

<style scoped>
.body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 4px var(--gutter) 32px;
}

.howto p,
.note {
  color: var(--muted);
  font-size: var(--text-15);
}

code {
  font-size: var(--text-14);
}

.theme h2 {
  font-size: var(--text-24);
  margin-bottom: 6px;
}

.row {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
}

.text {
  font-weight: 600;
}

audio {
  width: 100%;
  height: 40px;
}

.none {
  color: var(--bad);
  font-weight: 700;
  font-size: var(--text-14);
}
</style>
