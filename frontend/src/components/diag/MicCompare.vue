<script setup lang="ts">
// Comparaison des réglages du micro, sur la page de diagnostic (`services/voice/mic-compare.ts`).
// La même phrase se dit une fois par réglage, puis se réécoute : les prises restent en mémoire
// jusqu'à la sortie de la page. Une seule prise à la fois, et le micro se ferme entre deux :
// c'est à l'ouverture que le navigateur choisit ses traitements.
import { computed, onBeforeUnmount, reactive, ref } from 'vue'

import BpButton from '@/components/ui/BpButton.vue'
import BpCard from '@/components/ui/BpCard.vue'
import { playAudio, stopAudio } from '@/services/voice/audio'
import {
  COMPARE_PHRASE,
  describeTake,
  heardLine,
  MIC_PROFILES,
  releaseTake,
  startTake,
  stopTake,
  transcribeTake,
  type MicProfile,
  type MicTake,
} from '@/services/voice/mic-compare'
import { cancelRecording } from '@/services/voice/recorder'
import { stopSpeaking } from '@/services/voice/tts'

defineProps<{ disabled?: boolean }>()
const emit = defineEmits<{ log: [text: string]; busy: [value: boolean]; summary: [string[]] }>()

const takes = reactive<Record<string, MicTake>>({})
const failures = reactive<Record<string, string>>({})
const recording = ref<string | null>(null)
/** Le micro s'ouvre ou se ferme : ni départ ni arrêt pendant ce temps. */
const switching = ref(false)
const playing = ref<string | null>(null)
let left = false

const main = computed(() => MIC_PROFILES.filter((profile) => !profile.extra))
const extra = computed(() => MIC_PROFILES.filter((profile) => profile.extra))

function lines(profile: MicProfile): string[] {
  const take = takes[profile.id]
  return take ? [...describeTake(take), heardLine(take)] : []
}

function publish(): void {
  emit(
    'summary',
    MIC_PROFILES.flatMap((profile) =>
      lines(profile).map((line, i) => (i === 0 ? `${profile.title}\n  ${line}` : `  ${line}`)),
    ),
  )
}

async function start(profile: MicProfile): Promise<void> {
  if (recording.value || switching.value) return
  switching.value = true
  recording.value = profile.id
  delete failures[profile.id]
  emit('busy', true)
  stopSpeaking()
  stopAudio()
  playing.value = null
  const failure = await startTake(profile, () => void finish(profile))
  switching.value = false
  if (left) return
  if (failure) {
    recording.value = null
    failures[profile.id] = failure
    emit('log', `${profile.title} : ${failure}`)
    emit('busy', false)
    return
  }
  emit('log', `${profile.title} : enregistrement`)
}

async function finish(profile: MicProfile): Promise<void> {
  if (recording.value !== profile.id || switching.value) return
  switching.value = true
  const take = await stopTake()
  switching.value = false
  recording.value = null
  if (left) {
    if (take) releaseTake(take)
    return
  }
  emit('busy', false)
  if (!take) {
    failures[profile.id] = 'rien enregistré'
    emit('log', `${profile.title} : rien enregistré`)
    return
  }
  const previous = takes[profile.id]
  if (previous) releaseTake(previous)
  takes[profile.id] = take
  for (const line of describeTake(take)) emit('log', `${profile.title} : ${line}`)
  publish()
  const answer = await transcribeTake(take)
  // Une prise refaite pendant l'envoi a remplacé celle-ci : sa réponse ne vaut plus
  if (left || takes[profile.id]?.url !== take.url) return
  Object.assign(takes[profile.id]!, answer)
  emit('log', `${profile.title} : ${heardLine(takes[profile.id]!)}`)
  publish()
}

async function play(profile: MicProfile): Promise<void> {
  const take = takes[profile.id]
  if (!take) return
  playing.value = profile.id
  try {
    await playAudio(take.url)
  } catch {
    emit('log', `${profile.title} : lecture impossible`)
  } finally {
    if (playing.value === profile.id) playing.value = null
  }
}

onBeforeUnmount(() => {
  left = true
  void cancelRecording()
  stopAudio()
  for (const take of Object.values(takes)) releaseTake(take)
})
</script>

<template>
  <section class="compare">
    <h2>Réglages du micro</h2>
    <p class="note">
      Dis la même phrase à chaque prise, à la même distance du téléphone. Réécoute ensuite les
      prises l’une après l’autre, avec des écouteurs si tu peux.
    </p>
    <p class="phrase" lang="en">{{ COMPARE_PHRASE }}</p>

    <template v-for="(group, g) in [main, extra]" :key="g">
      <p v-if="g === 1" class="note">
        Facultatif : un traitement coupé à la fois. « Non réglable » veut dire que le navigateur
        ignore ce réglage.
      </p>
      <BpCard v-for="profile in group" :key="profile.id" tone="outline" :data-profile="profile.id">
        <h3>{{ profile.title }}</h3>
        <p class="note">{{ profile.detail }}</p>
        <ul v-if="takes[profile.id]" class="facts" aria-live="polite">
          <li v-for="line in lines(profile)" :key="line">{{ line }}</li>
        </ul>
        <p v-if="failures[profile.id]" class="failure" role="alert">
          Échec : {{ failures[profile.id] }}.
        </p>
        <div class="actions">
          <BpButton
            v-if="recording === profile.id"
            variant="sun"
            :disabled="switching"
            @click="finish(profile)"
          >
            {{ switching ? 'Une seconde…' : 'Arrêter' }}
          </BpButton>
          <BpButton
            v-else
            :disabled="disabled || recording !== null || switching"
            @click="start(profile)"
          >
            {{ takes[profile.id] ? 'Refaire la prise' : 'Enregistrer' }}
          </BpButton>
          <BpButton
            v-if="takes[profile.id]"
            variant="ghost"
            :disabled="disabled || recording !== null || switching"
            @click="play(profile)"
          >
            {{ playing === profile.id ? 'Lecture…' : 'Réécouter' }}
          </BpButton>
        </div>
      </BpCard>
    </template>
  </section>
</template>

<style scoped>
.compare {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

h2 {
  font-size: var(--text-22);
}

h3 {
  font-size: var(--text-20);
  line-height: 1.2;
}

.note {
  color: var(--muted);
  font-size: var(--text-15);
}

.phrase {
  font-family: var(--f-display);
  font-size: var(--text-22);
  font-weight: 800;
}

.facts {
  list-style: none;
  margin: 10px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: var(--text-15);
  overflow-wrap: anywhere;
}

.facts li:last-child {
  font-weight: 700;
}

.failure {
  margin-top: 10px;
  font-weight: 700;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 10px;
}
</style>
