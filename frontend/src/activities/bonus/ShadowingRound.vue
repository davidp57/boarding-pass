<script setup lang="ts">
// Shadowing (BIZ-012). Pour chaque phrase, l'app la lit en vitesse lente puis normale pendant que
// l'apprenant la répète en même temps ; ces deux passages s'enchaînent seuls. Le troisième est
// pour lui : il la dit seul au micro (ou « Je l'ai dit »). Seul ce micro demande un geste.
// Sans synthèse vocale, les passages automatiques sont sautés : la phrase reste lisible à l'écran.
// Événement : `shadowing_completed` par phrase (réussie, ou passée avec `ok: false`).
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import PronText from '@/components/themes/PronText.vue'
import BpButton from '@/components/ui/BpButton.vue'
import { MicButton, SpeakButton } from '@/components/voice'
import {
  isAutomaticPass,
  nextShadowingPass,
  SHADOWING_PASSES,
  type ShadowingPass,
} from '@/core/bonus'
import { drawSeeded } from '@/core/bonus/shuffle'
import type { MatchResult } from '@/core/match'
import { speak, stopSpeaking } from '@/services/voice/tts'
import { useProfileStore } from '@/stores/profile'
import type { Theme } from '@/core/levels'

import { AFTER_SUCCESS_MS } from '../constants'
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

const { fr, record, cheer, finale } = useActivity()
const profile = useProfileStore()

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
  return 'À toi, tout seul : garde le doigt sur le micro.'
})

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Lit la phrase à la vitesse du passage ; sans synthèse, passe au suivant sans bruit. */
async function readAloud(speed: 'slow' | 'normal'): Promise<void> {
  try {
    await speak(word.value.en, { accent: profile.profile?.voice ?? 'en-US', speed })
  } catch {
    // La phrase reste à l'écran et le bouton « Écouter » du passage final reste disponible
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

    <section :key="word.id" class="card" :data-word="word.id" aria-label="Phrase à répéter">
      <p class="tag">{{ help }}</p>
      <p class="big" lang="en">{{ word.en }}</p>
      <p class="sub">
        <PronText :text="word.pron" :level="pronLevel(theme, word.id)" sep />{{ fr(word.fr) }}
      </p>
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

    <div v-if="pass === 'solo'" class="say thumb-foot">
      <SpeakButton :text="word.en" variant="pill" label="Réécouter" />
      <BpButton v-if="!said" variant="ghost" @click="finishWord(false, false)">
        Passer cette phrase
      </BpButton>
      <MicButton
        :expected="word.en"
        idle-help="Dis la phrase tout seul, avec le même rythme."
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
  gap: 16px;
  flex: 1;
}

.kicker {
  color: var(--muted);
  font-weight: 700;
  font-size: 14px;
}

.card {
  position: relative;
  overflow: hidden;
  border-radius: var(--r-l);
  padding: 20px;
  background: var(--lagoon);
  color: var(--on-lagoon);
  box-shadow: var(--shadow-ticket);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.card::after {
  content: '';
  position: absolute;
  right: -40px;
  top: -40px;
  width: 140px;
  height: 140px;
  border-radius: 50%;
  border: 16px solid rgb(255 255 255 / 0.14);
  pointer-events: none;
}

.tag {
  font-weight: 700;
  font-size: 14px;
  opacity: 0.9;
}

.big {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: clamp(32px, 11vw, 48px);
  line-height: 1.05;
}

.sub {
  font-weight: 600;
  opacity: 0.9;
}

.passes {
  list-style: none;
  margin: 4px 0 0;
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
  font-size: 14px;
  border: 2px solid rgb(255 255 255 / 0.35);
  opacity: 0.75;
}

.passes li[data-state='current'],
.passes li[data-state='playing'] {
  background: var(--sun);
  border-color: var(--sun);
  color: var(--on-bright);
  opacity: 1;
}

.passes li[data-state='playing'] {
  animation: beat 1s var(--ease-out) infinite;
}

.passes li[data-state='past'] {
  opacity: 1;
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
