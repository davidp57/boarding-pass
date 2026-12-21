<script setup lang="ts">
// Quiz d'écoute (BIZ-003). L'app lit un mot du thème ; l'apprenant choisit son sens parmi
// quatre propositions distinctes, toutes tirées du thème (`quizQuestions`, dans `core/answers`). Pour finir, il dit à voix haute un
// mot du quiz (le premier raté, sinon le dernier).
// Variante inverse (`reverse`) : il voit le français et dit l'anglais au micro ; la réponse est
// juste si elle passe au micro sans échec, ou par « Je l'ai dit » sans échec préalable
// (`spokenAnswerOk`).
// Chaque réponse produit `quiz_answered`, la fin `quiz_completed` (`correct`, `total`).
import { computed, onMounted, ref } from 'vue'

import PronText from '@/components/themes/PronText.vue'
import BpButton from '@/components/ui/BpButton.vue'
import BpIcon from '@/components/ui/BpIcon.vue'
import { MicButton, SpeakButton } from '@/components/voice'
import { quizQuestions, spokenAnswerOk } from '@/core/answers'
import type { MatchResult } from '@/core/match'
import { speak } from '@/services/voice/tts'
import { useProfileStore } from '@/stores/profile'
import type { Word } from '@/types/generated/theme'
import type { Theme } from '@/core/levels'

import { QUIZ_IDS } from './constants'
import { pronLevel, useActivity, type ActivityResult } from './shared'
import { freshSeed } from './text'

const props = withDefaults(
  defineProps<{
    theme: Theme
    reverse?: boolean
    /** Mots interrogés (séance) ; par défaut, `count` mots tirés du thème. */
    words?: Word[]
    count?: number
    /** Graine du tirage (tests) ; par défaut, un tirage neuf. */
    seed?: string
  }>(),
  { reverse: false, words: undefined, count: 5, seed: undefined },
)

const emit = defineEmits<{ progress: [current: number, total: number]; done: [ActivityResult] }>()

const { fr, record, cheer, finale, sounds } = useActivity()
const profile = useProfileStore()

const questions = quizQuestions({
  pool: props.theme.words,
  words: props.words,
  count: props.count,
  seed: props.seed ?? freshSeed(),
  translate: fr,
})
const quizId = props.reverse ? QUIZ_IDS.reverse : QUIZ_IDS.listening
const index = ref(0)
const question = computed(() => questions[index.value]!)
const picked = ref<string | null>(null)
const answered = ref(false)
const correct = ref(0)
const missed: Word[] = []
// Échecs au micro sur la question en cours (variante inverse)
let failures = 0
const phase = ref<'quiz' | 'final'>('quiz')
const finalWord = computed(() => missed[0] ?? questions[questions.length - 1]!.word)
const finished = ref(false)

const last = computed(() => index.value === questions.length - 1)
const total = questions.length + (props.reverse ? 0 : 1)

function say(word: Word): void {
  speak(word.en, {
    accent: profile.profile?.voice ?? 'en-US',
    speed: profile.profile?.slowSpeech ? 'slow' : 'normal',
  }).catch(() => {
    // Sans synthèse, le bouton « Écouter » le dit déjà ; rien à ajouter ici
  })
}

onMounted(() => {
  emit('progress', 1, total)
  if (!props.reverse) say(question.value.word)
})

async function answer(ok: boolean): Promise<void> {
  answered.value = true
  if (ok) {
    correct.value += 1
    cheer()
  } else {
    missed.push(question.value.word)
  }
  await record('quiz_answered', {
    themeId: props.theme.id,
    quizId,
    questionId: question.value.word.id,
    ok,
  })
}

function choose(option: string): void {
  if (answered.value) return
  picked.value = option
  const ok = option === question.value.answer
  sounds.play(ok ? 'ok' : 'retry')
  void answer(ok)
}

function onResult(result: MatchResult): void {
  if (answered.value) return
  if (result.ok) void answer(spokenAnswerOk(failures))
  else failures += 1
}

function onSaid(): void {
  if (!answered.value) void answer(spokenAnswerOk(failures))
}

async function complete(): Promise<void> {
  if (finished.value) return
  finished.value = true
  await record('quiz_completed', {
    themeId: props.theme.id,
    quizId,
    correct: correct.value,
    total: questions.length,
  })
  finale()
  emit('done', {
    summary: `Quiz d'écoute, ${correct.value} bonne${correct.value > 1 ? 's' : ''} réponse${correct.value > 1 ? 's' : ''} sur ${questions.length}`,
  })
}

function next(): void {
  // Le bouton qui s'efface reste cliquable pendant sa transition : pas de question sautée
  if (!answered.value || phase.value !== 'quiz') return
  if (last.value) {
    if (props.reverse) void complete()
    else {
      phase.value = 'final'
      emit('progress', total, total)
    }
    return
  }
  index.value += 1
  picked.value = null
  answered.value = false
  failures = 0
  emit('progress', index.value + 1, total)
  if (!props.reverse) say(question.value.word)
}

function optionState(option: string): string | undefined {
  if (!answered.value) return undefined
  if (option === question.value.answer) return 'ok'
  if (option === picked.value) return 'bad'
  return 'off'
}
</script>

<template>
  <div class="quiz">
    <template v-if="phase === 'quiz'">
      <p class="kicker">
        {{ reverse ? 'Dis-le en anglais' : "Quiz d'écoute" }} · {{ index + 1 }} sur
        {{ questions.length }} · {{ theme.title }}
      </p>

      <section
        v-if="!reverse"
        :key="question.word.id"
        :data-word="question.word.id"
        class="prompt"
        aria-label="Mot à écouter"
      >
        <p class="prompt-tag">Écoute, puis choisis le sens</p>
        <div class="prompt-play">
          <SpeakButton :text="question.word.en" />
          <SpeakButton :text="question.word.en" speed="slow" />
        </div>
        <p v-if="answered" class="reveal" lang="en">
          {{ question.word.en }}
          <small
            ><PronText :text="question.word.pron" :level="pronLevel(theme, question.word.id)"
          /></small>
        </p>
      </section>
      <section
        v-else
        :key="question.word.id"
        :data-word="question.word.id"
        class="prompt"
        aria-label="Mot à traduire"
      >
        <p class="prompt-tag">Comment dit-on en anglais :</p>
        <p class="prompt-fr">{{ question.answer }}</p>
        <p v-if="answered" class="reveal" lang="en">
          {{ question.word.en }}
          <small
            ><PronText :text="question.word.pron" :level="pronLevel(theme, question.word.id)"
          /></small>
        </p>
      </section>

      <ul v-if="!reverse" class="options" aria-label="Propositions">
        <li v-for="option in question.options" :key="option">
          <button
            type="button"
            class="option"
            :data-state="optionState(option)"
            :aria-disabled="answered"
            @click="choose(option)"
          >
            <span>{{ option }}</span>
            <BpIcon v-if="optionState(option) === 'ok'" name="check" :size="22" />
            <BpIcon v-else-if="optionState(option) === 'bad'" name="close" :size="22" />
          </button>
        </li>
      </ul>
      <div v-else class="say thumb-foot">
        <SpeakButton
          v-if="answered"
          :text="question.word.en"
          variant="pill"
          label="Écouter la réponse"
        />
        <MicButton
          :expected="question.word.en"
          idle-help="Garde le doigt sur le micro et dis-le en anglais."
          :model="answered ? undefined : ''"
          :next="answered ? (last ? 'Terminer' : 'Suivant') : undefined"
          @result="onResult"
          @said="onSaid"
          @next="next"
        />
      </div>

      <div v-if="!reverse" class="foot thumb-foot">
        <Transition name="next">
          <BpButton v-if="answered" @click="next">{{ last ? 'Terminer' : 'Suivant' }}</BpButton>
        </Transition>
      </div>
    </template>

    <template v-else>
      <p class="kicker">Pour finir · à toi de le dire</p>
      <section class="prompt" aria-label="Mot à dire">
        <p class="prompt-tag">Dis ce mot à voix haute</p>
        <p class="prompt-en" lang="en">{{ finalWord.en }}</p>
        <p class="prompt-sub">
          <PronText :text="finalWord.pron" :level="pronLevel(theme, finalWord.id)" sep />{{
            fr(finalWord.fr)
          }}
        </p>
        <SpeakButton :text="finalWord.en" variant="pill" />
      </section>
      <div class="say thumb-foot">
        <MicButton
          :expected="finalWord.en"
          :idle-help="`Garde le doigt sur le micro et dis « ${finalWord.en} ».`"
          @result="(result) => result.ok && complete()"
          @said="complete"
        />
      </div>
    </template>
  </div>
</template>

<style scoped>
.quiz {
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

.prompt {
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

.prompt::after {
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

.prompt-tag {
  font-weight: 700;
  font-size: 14px;
  opacity: 0.9;
}

.prompt-play {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.prompt-fr,
.prompt-en {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: clamp(32px, 11vw, 48px);
  line-height: 1.05;
}

.prompt-sub {
  font-weight: 600;
  opacity: 0.9;
}

.prompt :deep(.speak--pill) {
  align-self: flex-start;
}

.reveal {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: 30px;
  line-height: 1.1;
  animation: pop var(--t-mid) var(--ease-bounce);
}

.reveal small {
  font-family: var(--f-body);
  font-weight: 600;
  font-size: 16px;
  opacity: 0.9;
}

.options {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 10px;
}

.option {
  width: 100%;
  min-height: 60px;
  border-radius: var(--r-m);
  border: 2px solid var(--line);
  background: var(--surface);
  color: var(--ink);
  font-weight: 700;
  font-size: 18px;
  padding: 10px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  text-align: left;
  transition:
    transform var(--t-fast) var(--ease-out),
    background var(--t-fast),
    border-color var(--t-fast);
}

.option:active:not([aria-disabled='true']) {
  transform: scale(0.98);
}

.option[data-state='ok'] {
  background: var(--ok);
  border-color: var(--ok-deep);
  color: var(--on-state);
  animation: pop var(--t-mid) var(--ease-bounce);
}

.option[data-state='bad'] {
  background: var(--bad);
  border-color: var(--bad-deep);
  color: var(--on-state);
  animation: shake var(--t-mid) var(--ease-out);
}

.option[data-state='off'] {
  opacity: 0.55;
}

.say {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  margin-top: auto;
}

.foot {
  margin-top: auto;
  min-height: var(--tap-main);
}

.next-enter-active {
  transition:
    transform var(--t-mid) var(--ease-bounce),
    opacity var(--t-mid);
}

.next-enter-from {
  transform: translateY(12px);
  opacity: 0;
}

@keyframes pop {
  0% {
    transform: scale(0.92);
  }
}

@keyframes shake {
  25% {
    transform: translateX(-6px);
  }
  75% {
    transform: translateX(6px);
  }
}
</style>
