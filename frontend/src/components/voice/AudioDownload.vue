<script setup lang="ts">
// « Disponible hors ligne » : télécharge une liste de fichiers audio, ceux d'un thème
// (`themes/OfflineAudio.vue`) ou du dictionnaire (`dictionary/OfflineDictionary.vue`). La taille est
// annoncée avant, rien ne part sans un second geste.
// Ce que montre le bouton se relit toujours dans le cache : ni une annulation, ni une coupure, ni un
// réglage changé ne peuvent lui faire dire autre chose que ce qui est vraiment sur l'appareil.
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import { plural } from '@/components/progress/labels'
import { BpButton, BpIcon } from '@/components/ui'
import { formatBytes } from '@/services/pwa/storage'
import { useScreenAwake } from '@/services/pwa/wakeLock'
import { audioSize, downloadAudio, MAX_SIZED, missingAudio } from '@/services/voice/offline'

const props = defineProps<{
  /** Fichiers à garder ; vide, rien ne s'affiche. */
  urls: readonly string[]
  /** Ce que c'est, avant le premier geste. */
  pitch: string
  /** Ce que l'on peut faire une fois tout téléchargé. */
  done: string
  /** À quoi servent les fichiers manquants, après « Il te manque N fichiers sur M ». */
  purpose: string
  /** Précision après « N fichiers à télécharger ». */
  scope?: string
}>()

// Le profil se relit du serveur sans rien changer : seule une autre liste de fichiers compte
const wanted = computed(() => props.urls.join(' '))

type Phase = 'checking' | 'idle' | 'measuring' | 'offer' | 'loading' | 'ready'
const phase = ref<Phase>('checking')
const missing = ref<string[]>([])
const bytes = ref(0)
const loaded = ref(0)
const problem = ref('')
// En veille, le téléphone couperait un long téléchargement
useScreenAwake(() => phase.value === 'loading')

let running: AbortController | null = null

/** Nouvelle opération : la précédente s'arrête, et n'a plus le droit de changer l'écran. */
function begin(next: Phase): AbortSignal {
  running?.abort()
  running = new AbortController()
  phase.value = next
  return running.signal
}

/** Relit le cache et montre ce qui s'y trouve. */
async function check(): Promise<void> {
  const signal = begin('checking')
  let absent = [...props.urls]
  try {
    absent = await missingAudio(props.urls)
  } catch (error) {
    console.warn('Cache audio illisible', error)
  }
  if (signal.aborted) return
  missing.value = absent
  phase.value = absent.length === 0 ? 'ready' : 'idle'
}

watch(
  wanted,
  () => {
    problem.value = ''
    void check()
  },
  { immediate: true },
)
onBeforeUnmount(() => running?.abort())

/** Ce qui a empêché l'opération, dit simplement. */
function reason(error: unknown): string {
  if (error instanceof DOMException && error.name === 'QuotaExceededError')
    return 'Il n’y a plus assez de place sur cet appareil.'
  if (!navigator.onLine || error instanceof TypeError)
    return 'Il faut du réseau pour télécharger. Réessaie une fois en ligne.'
  return 'Le téléchargement n’a pas abouti. Réessaie plus tard.'
}

async function run(next: Phase, work: (signal: AbortSignal) => Promise<void>): Promise<void> {
  problem.value = ''
  const signal = begin(next)
  try {
    await work(signal)
  } catch (error) {
    if (signal.aborted) return
    console.warn('Audio hors ligne', error)
    problem.value = reason(error)
    await check()
  }
}

/** Premier geste : la taille de ce qui manque. */
function measure(): void {
  void run('measuring', async (signal) => {
    // Des fichiers ont pu arriver depuis : une écoute, ou la fin d'un téléchargement annulé
    missing.value = await missingAudio(props.urls)
    if (missing.value.length === 0) return check()
    const size = await audioSize(missing.value, signal)
    if (signal.aborted) return
    bytes.value = size
    phase.value = 'offer'
  })
}

/** Second geste : le téléchargement. */
function download(): void {
  loaded.value = 0
  void run('loading', async (signal) => {
    await downloadAudio(missing.value, signal, () => {
      if (!signal.aborted) loaded.value += 1
    })
    if (!signal.aborted) await check()
  })
}

const partial = computed(() => missing.value.length < props.urls.length)
const percent = computed(() =>
  missing.value.length ? Math.round((loaded.value / missing.value.length) * 100) : 0,
)
</script>

<template>
  <section v-if="urls.length && phase !== 'checking'" class="offline" aria-labelledby="h-offline">
    <div class="head">
      <BpIcon :name="phase === 'ready' ? 'check' : 'offline'" :size="24" />
      <h2 id="h-offline">
        {{ phase === 'ready' ? 'Audio disponible hors ligne' : 'Audio hors ligne' }}
      </h2>
    </div>

    <p v-if="phase === 'ready'">{{ done }}</p>
    <template v-else-if="phase === 'offer'">
      <p>
        {{ plural(missing.length, 'fichier') }} à télécharger{{ scope ? ` ${scope}` : '' }}&nbsp;:
        <b>{{ missing.length > MAX_SIZED ? 'environ ' : '' }}{{ formatBytes(bytes) }}</b
        >.
      </p>
      <div class="row">
        <BpButton variant="ghost" @click="download">Télécharger</BpButton>
        <BpButton variant="link" @click="check">Pas maintenant</BpButton>
      </div>
    </template>
    <template v-else-if="phase === 'loading'">
      <div
        class="bar"
        role="progressbar"
        aria-label="Téléchargement de l’audio"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="percent"
      >
        <i :style="{ width: `${percent}%` }" />
      </div>
      <p>{{ loaded }} sur {{ missing.length }}</p>
      <BpButton variant="ghost" block @click="check">Annuler</BpButton>
    </template>
    <template v-else>
      <p>
        {{
          partial
            ? `Il te manque ${plural(missing.length, 'fichier')} sur ${urls.length} ${purpose}`
            : pitch
        }}
      </p>
      <BpButton variant="ghost" block :loading="phase === 'measuring'" @click="measure">
        Disponible hors ligne
      </BpButton>
    </template>
    <p v-if="problem" class="problem" role="alert">{{ problem }}</p>
  </section>
</template>

<style scoped>
.offline {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 16px;
  border-radius: var(--r-m);
  background: var(--sunk);
}

.head {
  display: flex;
  align-items: center;
  gap: 10px;
}

h2 {
  font-size: var(--text-22);
}

p {
  margin: 0;
  color: var(--muted);
}

.row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.row > * {
  flex: 1 1 auto;
}

.bar {
  height: 10px;
  border-radius: var(--r-pill);
  background: var(--line);
  overflow: hidden;
}

.bar i {
  display: block;
  height: 100%;
  background: var(--lagoon);
  transition: width var(--t-fast);
}

.problem {
  color: var(--ink);
  font-weight: 600;
}
</style>
