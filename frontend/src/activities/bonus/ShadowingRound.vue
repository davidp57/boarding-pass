<script setup lang="ts">
// Shadowing (BIZ-012, BIZ-044). L'apprenant répète la phrase d'exemple d'un mot, où le mot appris
// est obligatoire. Pour chaque phrase, l'app la lit en vitesse lente puis normale pendant que
// l'apprenant la répète en même temps ; ces deux passages s'enchaînent seuls. Le troisième est
// pour lui : il la dit seul au micro (ou « Je l'ai dit »). Seul ce micro demande un geste.
// Sans synthèse vocale, les passages automatiques sont sautés : la phrase reste lisible à l'écran.
// Événement : `shadowing_completed` par phrase (réussie, ou passée avec `ok: false`).
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import BpButton from '@/components/ui/BpButton.vue'
import { useAudioNotice } from '@/components/voice'
import {
  isAutomaticPass,
  nextShadowingPass,
  SHADOWING_PASSES,
  type ShadowingPass,
} from '@/core/bonus'
import { drawSeeded } from '@/core/bonus/shuffle'
import type { MatchResult } from '@/core/match'
import { utterance } from '@/core/sentence'
import { speak, stopSpeaking } from '@/services/voice/tts'
import { useProfileStore } from '@/stores/profile'
import type { Theme } from '@/core/levels'

import { AFTER_SUCCESS_MS } from '../constants'
import SentenceCard from '../SentenceCard.vue'
import SentenceMic from '../SentenceMic.vue'
import { pronLevel, useActivity, type ActivityResult } from '../shared'
import { freshSeed } from '../text'
import { PASS_PAUSE_MS, SHADOWING_COUNT } from './constants'

const props = withDefaults(
  defineProps<{
    theme: Theme
    count?: number
    /** Graine du tirage (tests) ; par défaut, un tirage neuf. */
    seed?: string
  }>(),
  { count: SHADOWING_COUNT, seed: undefined },
)

const emit = defineEmits<{ progress: [current: number, total: number]; done: [ActivityResult] }>()

const { record, cheer, finale } = useActivity()
const profile = useProfileStore()
const notice = useAudioNotice()

/** Des expressions d'abord (le rythme s'y travaille mieux), complétées par des mots seuls. */
function pick() {
  const seed = props.seed ?? freshSeed()
  const phrases = props.theme.words.filter((w) => w.kind === 'phrase')
  const others = props.theme.words.filter((w) => w.kind !== 'phrase')
  const chosen = drawSeeded(phrases, props.count, `${seed}:p`)
  return [...chosen, ...drawSeeded(others, props.count - chosen.length, `${seed}:w`)]
}

const words = pick()
const total = words.length
const index = ref(0)
const word = computed(() => words[index.value]!)
const pass = ref<ShadowingPass>('slow')
/** Le passage automatique en cours de lecture (pour l'animer). */
const playing = ref(false)
const said = ref(false)
const missing = ref<readonly number[]>([])
const done = ref(0)
let run = 0

const PASS_LABELS: Record<ShadowingPass, string> = {
  slow: 'Lent',
  normal: 'Normal',
  solo: 'À toi',
}

const help = computed(() => {
  if (pass.value === 'slow') return 'Répète en même temps, doucement.'
  if (pass.value === 'normal') return 'Maintenant au vrai rythme.'
  return 'À toi, tout seul.'
})

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Lit la phrase à la vitesse du passage ; sans synthèse, passe au suivant sans bruit. */
async function readAloud(speed: 'slow' | 'normal'): Promise<void> {
  try {
    await speak(utterance(word.value).text, { accent: profile.profile?.voice ?? 'en-US', speed })
  } catch (error) {
    notice.tellOnce(error)
    // La phrase reste à l'écran et le bouton « La phrase » du passage final reste disponible
  }
}

/** Enchaîne les passages automatiques de la phrase en cours, jusqu'au micro. */
async function play(mine: number): Promise<void> {
  pass.value = 'slow'
  while (mine === run && isAutomaticPass(pass.value)) {
    playing.value = true
    await readAloud(pass.value as 'slow' | 'normal')
    playing.value = false
    if (mine !== run) return
    await wait(PASS_PAUSE_MS)
    const following = nextShadowingPass(pass.value)
    if (mine !== run || !following) return
    pass.value = following
  }
}

async function finishWord(ok: boolean, selfAssessed: boolean): Promise<void> {
  if (said.value) return
  said.value = true
  const mine = run
  if (ok) cheer()
  await record('shadowing_completed', {
    themeId: props.theme.id,
    wordId: word.value.id,
    ok,
    ...(selfAssessed ? { selfAssessed } : {}),
  })
  if (ok) await wait(AFTER_SUCCESS_MS)
  if (mine !== run) return
  done.value += ok ? 1 : 0
  if (index.value === total - 1) {
    finale()
    emit('done', {
      summary: `Shadowing : ${done.value} phrase${done.value > 1 ? 's' : ''} répétée${done.value > 1 ? 's' : ''} sur ${total}`,
    })
    return
  }
  index.value += 1
  said.value = false
  emit('progress', index.value + 1, total)
  void play(++run)
}

function onResult(result: MatchResult): void {
  if (result.ok) void finishWord(true, false)
}

onMounted(() => {
  emit('progress', 1, total)
  void play(++run)
})

onBeforeUnmount(() => {
  run += 1
  stopSpeaking()
})
</script>

<template>
  <div class="shadow">
    <p class="kicker">Shadowing · {{ index + 1 }} sur {{ total }} · {{ theme.title }}</p>

    <section :key="word.id" class="phrase" :data-word="word.id" aria-label="Phrase à répéter">
      <div class="top">
        <p class="tag">{{ help }}</p>
        <BpButton
          v-if="pass === 'solo' && !said"
          class="skip"
          variant="link"
          @click="finishWord(false, false)"
        >
          Passer cette phrase
        </BpButton>
      </div>
      <SentenceCard
        :word="word"
        :level="pronLevel(theme, word.id)"
        :listen="false"
        :missing="missing"
      />
      <ol class="passes" aria-label="Passages">
        <li
          v-for="p in SHADOWING_PASSES"
          :key="p"
          :data-state="
            p === pass
              ? playing
                ? 'playing'
                : 'current'
              : SHADOWING_PASSES.indexOf(p) < SHADOWING_PASSES.indexOf(pass)
                ? 'past'
                : 'next'
          "
          :aria-current="p === pass ? 'step' : undefined"
        >
          {{ PASS_LABELS[p] }}
        </li>
      </ol>
    </section>

    <div v-if="pass === 'solo'" class="say thumb-foot thumb-foot--tall">
      <SentenceMic
        v-model:missing="missing"
        :word="word"
        idle-help="Garde le doigt sur le micro et dis toute la phrase, au même rythme."
        @result="onResult"
        @said="finishWord(true, true)"
      />
    </div>
  </div>
</template>

<style scoped>
.shadow {
  display: flex;
  flex-direction: column;
  gap: 12px;
  flex: 1;
}

.kicker {
  color: var(--muted);
  font-weight: 700;
  font-size: var(--text-14);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.phrase {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.tag {
  flex: 1 1 calc(80px + var(--text-grow) * 12);
  font-weight: 700;
}

/* En haut plutôt que dans le pied du micro : la phrase et sa traduction restent visibles.
   Les marges négatives gardent une cible de 44 px sans agrandir la ligne. */
.skip {
  flex: none;
  min-height: 44px;
  margin-block: min(0px, var(--text-grow) - 12px);
  font-size: var(--text-15);
}

.passes {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.passes li {
  border-radius: var(--r-s, 12px);
  padding: 8px 4px;
  text-align: center;
  font-weight: 800;
  font-size: var(--text-14);
  border: 2px solid var(--line);
  color: var(--muted);
}

.passes li[data-state='current'],
.passes li[data-state='playing'] {
  background: var(--sun);
  border-color: var(--sun);
  color: var(--on-bright);
}

.passes li[data-state='playing'] {
  animation: beat 1s var(--ease-out) infinite;
}

.passes li[data-state='past'] {
  background: var(--sunk);
}

.say {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  margin-top: auto;
}

@keyframes beat {
  50% {
    transform: scale(1.05);
  }
}
</style>
