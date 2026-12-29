<script setup lang="ts">
// Quiz d'écoute (BIZ-003, BIZ-043). L'app lit un mot du thème ; l'apprenant choisit son sens parmi
// quatre propositions distinctes, toutes tirées du thème (`quizQuestions`, dans `core/answers`). Pour
// finir, il dit un mot du quiz dans sa phrase (le premier raté, sinon le dernier).
// Variante inverse (`reverse`) : il voit le sens français et la phrase anglaise avec un trou à la
// place du mot, et dit la phrase entière. La phrase française ne vient qu'après la réponse : elle
// contient parfois le mot anglais (« Magnum »). La réponse est juste si elle passe au micro sans
// échec, ou par « Je l'ai dit » sans échec ni silence préalable (`claimedAnswerOk`).
// « Je donne ma langue au chat » montre la réponse : la question est perdue, le quiz continue, et le
// mot part en révision (`givenUp`).
// Chaque réponse produit `quiz_answered`, la fin `quiz_completed` (`correct`, `total`).
import { computed, nextTick, onMounted, ref } from 'vue'

import PronText from '@/components/themes/PronText.vue'
import { announce } from '@/components/ui/announcer'
import BpButton from '@/components/ui/BpButton.vue'
import BpIcon from '@/components/ui/BpIcon.vue'
import { MicButton, SpeakButton, useAudioNotice } from '@/components/voice'
import { claimedAnswerOk, quizQuestions, spokenAnswerOk } from '@/core/answers'
import { isMicFailure, type MatchResult } from '@/core/match'
import { cloze, utterance } from '@/core/sentence'
import { speak } from '@/services/voice/tts'
import { useProfileStore } from '@/stores/profile'
import type { Word } from '@/types/generated/theme'
import type { Theme } from '@/core/levels'

import { QUIZ_IDS } from './constants'
import GiveUpButton from './GiveUpButton.vue'
import MarkedText from './MarkedText.vue'
import SentenceCard from './SentenceCard.vue'
import SentenceMic from './SentenceMic.vue'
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
const notice = useAudioNotice()

const questions = quizQuestions({
  pool: props.theme.words,
  words: props.words,
  count: props.count,
  seed: props.seed ?? freshSeed(),
  translate: fr,
  reverse: props.reverse,
})
const quizId = props.reverse ? QUIZ_IDS.reverse : QUIZ_IDS.listening
const index = ref(0)
const question = computed(() => questions[index.value]!)
/** Ce que la question inverse fait dire. */
const saying = computed(() => utterance(question.value.word))
const pieces = computed(() => cloze(question.value.word.en, saying.value.parts?.[1] ?? ''))
const mic = ref<InstanceType<typeof MicButton> | null>(null)
const picked = ref<string | null>(null)
const answered = ref(false)
/** L'apprenant a demandé la réponse de la question en cours. */
const givenUp = ref(false)
const prompt = ref<HTMLElement | null>(null)
/** Mot que l'app n'a pas pu lire, faute de réseau : il s'écrit, pour que la question ait un sens. */
const unheard = ref<string | null>(null)
const written = computed(() => unheard.value === question.value.word.id)
const missing = ref<readonly number[]>([])
const correct = ref(0)
const missed: Word[] = []
// Échecs au micro sur la question en cours (variante inverse)
let failures = 0
let silences = 0
const phase = ref<'quiz' | 'final'>('quiz')
const finalWord = computed(() => missed[0] ?? questions[questions.length - 1]!.word)
const finished = ref(false)

const last = computed(() => index.value === questions.length - 1)
const total = questions.length + (props.reverse ? 0 : 1)

function say(word: Word): void {
  speak(word.en, {
    accent: profile.profile?.voice ?? 'en-US',
    speed: profile.profile?.slowSpeech ? 'slow' : 'normal',
  }).catch((error: unknown) => {
    if (notice.tellOnce(error)) {
      unheard.value = word.id
      announce({ en: word.en })
    }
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
    ...(givenUp.value ? { givenUp: true } : {}),
  })
}

function choose(option: string): void {
  if (answered.value) return
  picked.value = option
  const ok = option === question.value.answer
  sounds.play(ok ? 'ok' : 'retry')
  const right = `« ${question.value.answer} »`
  announce(ok ? `Juste : ${right}.` : `Faux. La bonne réponse : ${right}.`)
  void answer(ok)
}

function onResult(result: MatchResult): void {
  if (answered.value) return
  if (result.ok) void answer(spokenAnswerOk(failures))
  else if (isMicFailure(result)) failures += 1
}

function onSaid(): void {
  if (answered.value) return
  announce(["C'est noté. La bonne réponse :", { en: saying.value.text }])
  void answer(claimedAnswerOk(failures, silences))
}

async function giveUp(): Promise<void> {
  if (answered.value) return
  // Une écoute en cours ne doit plus rien juger
  mic.value?.reset()
  givenUp.value = true
  announce(['Ce mot part dans tes révisions. La réponse :', { en: question.value.word.en }])
  void answer(false)
  // Le bouton touché disparaît : sans cela, un clavier ou un lecteur d'écran perdrait sa place
  await nextTick()
  prompt.value?.focus()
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
    missed: missed.map((word) => word.id),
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
  givenUp.value = false
  failures = 0
  silences = 0
  // Deux mots peuvent avoir la même phrase : le micro ne verrait pas la question changer
  mic.value?.reset(true)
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
        <p class="prompt-tag">
          {{ written ? 'Lis le mot, puis choisis le sens' : 'Écoute, puis choisis le sens' }}
        </p>
        <div class="prompt-play">
          <SpeakButton :text="question.word.en" />
          <SpeakButton :text="question.word.en" speed="slow" />
        </div>
        <p v-if="answered || written" class="reveal" lang="en">
          {{ question.word.en }}
          <small
            ><PronText :text="question.word.pron" :level="pronLevel(theme, question.word.id)"
          /></small>
        </p>
      </section>
      <section
        v-else
        :key="question.word.id"
        ref="prompt"
        :data-word="question.word.id"
        class="prompt"
        tabindex="-1"
        aria-label="Mot à traduire"
      >
        <p v-if="!answered" class="prompt-tag">Comment dit-on en anglais :</p>
        <p class="prompt-fr" :class="{ long: question.answer.length > 24 }">
          {{ question.answer }}
        </p>
        <p v-if="answered" class="reveal" lang="en">
          <template v-if="saying.parts">{{ question.word.en }}</template>
          <MarkedText v-else :parts="[{ text: saying.text }]" :missing="missing" />
          <small
            ><PronText :text="question.word.pron" :level="pronLevel(theme, question.word.id)"
          /></small>
        </p>
        <p v-if="saying.parts" class="prompt-sentence" lang="en">
          <MarkedText
            v-if="answered"
            :parts="saying.parts.map((text, n) => ({ text, strong: n === 1 }))"
            :missing="missing"
          />
          <template v-else
            >{{ saying.parts[0]
            }}<template v-for="(piece, n) in pieces" :key="n"
              ><template v-if="piece.hidden"
                ><span class="gap" role="img" aria-label="mot à trouver" lang="fr"></span
                >{{ n < pieces.length - 1 ? ' ' : '' }}</template
              ><template v-else>{{ piece.text }}</template></template
            >{{ saying.parts[2] }}</template
          >
        </p>
        <!-- Une expression qui se dit seule n'a pas de phrase autour : la réponse donnée la montre -->
        <p v-if="givenUp && !saying.parts" class="prompt-sentence" lang="en">
          {{ question.word.example.en }}
        </p>
        <p v-if="answered && (saying.parts || givenUp)" class="prompt-sub">
          {{ fr(question.word.example.fr) }}
        </p>
        <p v-if="givenUp" class="prompt-tag">Ce mot part dans tes révisions.</p>
      </section>
      <GiveUpButton v-if="reverse && !answered" @click="giveUp" />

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
      <div v-else class="say thumb-foot thumb-foot--tall">
        <SpeakButton
          v-if="answered"
          :text="saying.text"
          variant="pill"
          label="Écouter la réponse"
        />
        <MicButton
          ref="mic"
          v-model:missing="missing"
          :secret="!answered"
          :expected="saying.text"
          :required="saying.required"
          :idle-help="
            answered
              ? 'Tu peux la dire pour t’entraîner, ou passer à la suite.'
              : saying.parts
                ? 'Garde le doigt sur le micro et dis toute la phrase, avec le mot qui manque.'
                : 'Garde le doigt sur le micro et dis-le en anglais.'
          "
          :model="answered ? undefined : ''"
          :next="answered ? (last ? 'Terminer' : 'Suivant') : undefined"
          @result="onResult"
          @silence="silences += 1"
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
      <SentenceCard :word="finalWord" :level="pronLevel(theme, finalWord.id)" :missing="missing" />
      <div class="say thumb-foot thumb-foot--tall">
        <SentenceMic
          v-model:missing="missing"
          :word="finalWord"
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
  gap: 12px;
  flex: 1;
}

/* Une ligne au plus : un titre de thème long ne prend pas la place de la phrase */
.kicker {
  color: var(--muted);
  font-weight: 700;
  font-size: var(--text-14);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.prompt {
  position: relative;
  overflow: hidden;
  border-radius: var(--r-l);
  padding: 16px 18px;
  background: var(--lagoon);
  color: var(--on-lagoon);
  --missing-ink: var(--lagoon);
  --missing-ground: var(--on-lagoon);
  box-shadow: var(--shadow-ticket);
  display: flex;
  flex-direction: column;
  gap: 8px;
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
  font-size: var(--text-14);
  opacity: 0.9;
}

.prompt-play {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(calc(70px + var(--text-grow) * 5), 1fr));
  gap: 10px;
}

.prompt-fr {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: clamp(var(--text-32), 11vw, var(--text-48));
  line-height: 1.05;
}

/* Une définition (« des avions proches les uns des autres… ») laisse sa place à la phrase */
.prompt-fr.long {
  font-size: clamp(var(--text-22), 7vw, var(--text-28));
  line-height: 1.15;
}

.prompt-sentence {
  font-size: var(--text-19);
  font-weight: 700;
  line-height: 1.3;
}

.prompt-sentence :deep(mark) {
  background: none;
  color: inherit;
  text-decoration: underline 3px;
  text-underline-offset: 4px;
}

/* Même largeur pour tous les mots : le trou ne dit rien de leur longueur */
.gap {
  display: inline-block;
  width: 4.5em;
  border-bottom: 3px solid currentcolor;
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
  font-size: var(--text-30);
  line-height: 1.1;
  animation: pop var(--t-mid) var(--ease-bounce);
}

.reveal small {
  font-family: var(--f-body);
  font-weight: 600;
  font-size: var(--text-16);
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
  font-size: var(--text-18);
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
