<script setup lang="ts">
// Chat de jeu (BIZ-015). Une fenêtre de chat de groupe, comme en jeu : les coéquipiers écrivent,
// l'app lit chaque message à voix haute, et l'apprenant répond au micro ; sa phrase reconnue
// s'affiche comme son message. Le jargon (gg, brb, afk) est souligné, avec sa forme longue.
// Le moteur `core/bonus/chat.ts` dit quoi attendre ; ce composant tient les minuteries.
// Fin : `chat_completed` (`selfAssessed` si une réponse est passée par « Je l'ai dit »).
import { onBeforeUnmount, ref, shallowRef } from 'vue'

import PronText from '@/components/themes/PronText.vue'
import { announce } from '@/components/ui/announcer'
import BpButton from '@/components/ui/BpButton.vue'
import { MicButton, usePronunciation } from '@/components/voice'
import {
  confirmChatReply,
  deliverMessage,
  nextChatStep,
  replyToChat,
  startChat,
  type ChatState,
} from '@/core/bonus'
import type { MatchResult } from '@/core/match'
import { LEARNER_ROLE } from '@/core/scene'
import { stopSpeaking } from '@/services/voice/tts'
import type { ChatMessage, ChatScenario, ExpectedReply } from '@/types/generated/theme'
import type { Theme } from '@/core/levels'

import { AFTER_SUCCESS_MS } from '../constants'
import { useActivity, type ActivityResult } from '../shared'
import { useFollowBottom } from '../useFollowBottom'
import { slangIn, slangSegments } from './slang'
import { useLineVoice, wait } from './voice'

const props = defineProps<{ theme: Theme; chat: ChatScenario }>()
// Seuil de l'exigence de prononciation : un mot-clé écorché passe selon lui
const { threshold } = usePronunciation()
const emit = defineEmits<{ progress: [current: number, total: number]; done: [ActivityResult] }>()

const { fr, record, cheer, finale } = useActivity()
const { voice } = useLineVoice()

const slang = props.theme.slang ?? []
const players = new Map(props.chat.players.map((p, index) => [p.id, { ...p, index }]))
const messages = new Map(props.chat.messages.map((m) => [m.id, m]))
const total = props.chat.messages.filter((m) => m.reply).length || 1

const state = shallowRef<ChatState>(startChat(props.chat))
const phase = ref<'intro' | 'playing' | 'ended'>('intro')
/** Coéquipier en train d'écrire, pendant le délai avant son message. */
const typing = ref<string | null>(null)
/** Message auquel l'apprenant doit répondre maintenant. */
const awaiting = ref<{ message: ChatMessage; reply: ExpectedReply } | null>(null)
const answered = ref(false)
const log = ref<HTMLElement | null>(null)
let replies = 0
let selfAssessed = false
// État calculé par le juge à la dernière écoute, appliqué si la réponse passe
let pending: ChatState | null = null
// Chaque lancement de la boucle a son numéro : un démontage invalide l'ancien
let run = 0

function nameOf(id: string): string {
  return id === LEARNER_ROLE ? 'Toi' : (players.get(id)?.name ?? id)
}

/** Couleur du pseudo : une par coéquipier, comme dans un vrai chat de groupe. */
function tint(id: string): string {
  if (id === LEARNER_ROLE) return 'me'
  return `p${(players.get(id)?.index ?? 0) % 3}`
}

/** Juge du micro : la réponse passe par mots-clés (`replyToChat`), pas par la phrase modèle. */
function judge(alternatives: string[]): MatchResult {
  // Une écoute relancée pendant la pause qui suit une réponse acceptée : plus rien à juger
  if (answered.value) return { ok: true, score: 1, missing: [] }
  const { state: next, result } = replyToChat(
    props.chat,
    state.value,
    alternatives,
    slang,
    threshold.value,
  )
  pending = result.ok ? next : null
  return { ok: result.ok, score: result.ok ? 1 : 0, missing: [] }
}

// La fenêtre défile en elle-même : la page ne bouge pas
const { follow: scrollDown } = useFollowBottom(log)

/** Joue le chat jusqu'à la prochaine réponse attendue, ou jusqu'à la fin. */
async function play(mine: number): Promise<void> {
  while (mine === run) {
    const step = nextChatStep(props.chat, state.value)
    if (step.kind === 'end') {
      await end()
      return
    }
    if (step.kind === 'reply') {
      awaiting.value = { message: step.message, reply: step.reply }
      answered.value = false
      announce([
        `Réponds à ${nameOf(step.message.player)}, par exemple :`,
        { en: step.reply.sample.en },
        fr(step.reply.sample.fr),
      ])
      await scrollDown()
      return
    }
    typing.value = step.message.player
    await scrollDown()
    await wait(step.delayMs)
    if (mine !== run) return
    typing.value = null
    state.value = deliverMessage(props.chat, state.value)
    await scrollDown()
    await voice(step.message.en)
  }
}

function start(): void {
  phase.value = 'playing'
  void play(++run)
}

async function accept(next: ChatState): Promise<void> {
  if (answered.value) return
  answered.value = true
  state.value = next
  replies += 1
  emit('progress', Math.min(replies + 1, total), total)
  cheer()
  await scrollDown()
  const mine = run
  await wait(AFTER_SUCCESS_MS)
  if (mine !== run) return
  awaiting.value = null
  void play(mine)
}

function onResult(result: MatchResult): void {
  if (result.ok && pending) void accept(pending)
}

function onSaid(): void {
  if (answered.value) return
  selfAssessed = true
  void accept(confirmChatReply(props.chat, state.value))
}

async function end(): Promise<void> {
  if (phase.value === 'ended') return
  phase.value = 'ended'
  await record('chat_completed', {
    themeId: props.theme.id,
    chatId: props.chat.id,
    ...(selfAssessed ? { selfAssessed: true } : {}),
  })
  finale()
  emit('done', { summary: `Chat « ${props.chat.title} » terminé` })
}

emit('progress', 1, total)

onBeforeUnmount(() => {
  run += 1
  stopSpeaking()
})
</script>

<template>
  <div class="game-chat">
    <div v-if="phase === 'intro'" class="intro">
      <h2 class="title">{{ chat.title }}</h2>
      <p class="setting">{{ chat.setting }}</p>
      <p>
        Tes coéquipiers écrivent dans le chat, l'app lit leurs messages. Tu réponds au micro, avec
        tes mots : il suffit que le sens y soit.
      </p>
      <section v-if="slang.length" class="lexicon" aria-labelledby="h-slang">
        <h3 id="h-slang">Le jargon du chat</h3>
        <dl>
          <div v-for="term in slang" :key="term.id" class="term">
            <dt lang="en">{{ term.short }}</dt>
            <dd>
              <span lang="en">{{ term.long }}</span>
              <small
                >{{ fr(term.fr)
                }}<template v-if="theme.level === 'beginner'">
                  · se dit « {{ term.pron }} »</template
                ></small
              >
              <PronText
                v-if="theme.level === 'intermediate'"
                :text="term.pron"
                :level="theme.level"
              />
            </dd>
          </div>
        </dl>
      </section>
      <div class="thumb-foot">
        <BpButton @click="start">Rejoindre le groupe</BpButton>
      </div>
    </div>

    <template v-else>
      <section class="window" aria-label="Chat du groupe">
        <header class="bar">
          <span class="channel">Groupe</span>
          <ul class="roster" aria-label="Joueurs">
            <li v-for="player in chat.players" :key="player.id" :class="tint(player.id)">
              {{ player.name }}
            </li>
            <li class="me">Toi</li>
          </ul>
        </header>
        <ol ref="log" class="log">
          <li
            v-for="(line, n) in state.transcript"
            :key="n"
            :class="['line', { mine: line.from === LEARNER_ROLE }]"
          >
            <p lang="en">
              <b :class="tint(line.from)">{{ nameOf(line.from) }}</b>
              <template v-for="(part, k) in slangSegments(line.text, slang)" :key="k">
                <abbr v-if="part.slang" :title="part.slang.long">{{ part.text }}</abbr>
                <template v-else>{{ part.text }}</template>
              </template>
            </p>
            <template v-if="line.from !== LEARNER_ROLE">
              <small class="fr">{{ fr(messages.get(line.messageId)?.fr ?? '') }}</small>
              <ul v-if="slangIn(line.text, slang).length" class="glossary">
                <li v-for="term in slangIn(line.text, slang)" :key="term.id">
                  <b lang="en">{{ term.short }}</b> = <span lang="en">{{ term.long }}</span>
                </li>
              </ul>
            </template>
          </li>
          <li v-if="typing" class="line typing">
            <span :class="tint(typing)">{{ nameOf(typing) }}</span> écrit
            <span class="dots" aria-hidden="true"><i /><i /><i /></span>
          </li>
        </ol>
      </section>

      <div v-if="awaiting" class="reply thumb-foot thumb-foot--tall">
        <p class="prompt">
          Réponds à <b>{{ nameOf(awaiting.message.player) }}</b
          >, par exemple :
        </p>
        <p class="sample" lang="en">{{ awaiting.reply.sample.en }}</p>
        <p class="sample-fr">{{ fr(awaiting.reply.sample.fr) }}</p>
        <MicButton
          :expected="awaiting.reply.sample.en"
          :judge="judge"
          idle-help="Garde le doigt sur le micro et réponds dans le chat."
          success-help="Message envoyé."
          @result="onResult"
          @said="onSaid"
        />
      </div>
    </template>
  </div>
</template>

<style scoped>
.game-chat {
  display: flex;
  flex-direction: column;
  gap: 14px;
  flex: 1;
}

.intro {
  display: flex;
  flex-direction: column;
  gap: 14px;
  font-size: var(--text-17);
}

.title {
  font-size: var(--text-40);
  line-height: 1;
}

.setting {
  color: var(--muted);
  font-weight: 600;
}

.lexicon {
  background: var(--board);
  color: var(--board-text);
  border-radius: var(--r-m);
  border: 2px solid var(--board-line);
  padding: 14px 16px 16px;
}

.lexicon h3 {
  font-size: var(--text-22);
  color: var(--board-ink);
  margin-bottom: 8px;
}

.lexicon dl {
  margin: 0;
  display: grid;
  gap: 10px;
}

.term {
  display: grid;
  grid-template-columns: calc(62px + var(--text-grow) * 2.5) 1fr;
  align-items: baseline;
  gap: 10px;
}

.term dt {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-28);
  line-height: 1;
  color: var(--board-ink);
}

.term dd {
  margin: 0;
  display: flex;
  flex-direction: column;
  font-weight: 700;
}

.term small {
  color: var(--board-muted);
  font-weight: 500;
  font-size: var(--text-14);
}

.intro > :last-child {
  margin-top: auto;
}

/* La fenêtre de chat garde le noir du jeu, en clair comme en sombre ; elle occupe la hauteur
   libre de l'écran et défile en elle-même, comme en jeu, au-dessus de la zone de réponse */
.window {
  flex: 1 1 0;
  min-height: calc(220px + var(--text-grow) * 12);
  display: flex;
  flex-direction: column;
  background: var(--board);
  color: var(--board-text);
  border-radius: var(--r-m);
  border: 2px solid var(--board-line);
  overflow: hidden;
}

.bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-bottom: 2px solid var(--board-line);
  font-size: var(--text-13);
  font-weight: 700;
}

.channel {
  flex: none;
  color: var(--board-ink);
  font-family: var(--f-display);
  font-size: var(--text-18);
  letter-spacing: 0.02em;
}

.roster {
  list-style: none;
  margin: 0;
  padding: 0;
  flex: 1 1 calc(100px + var(--text-grow) * 8);
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 4px 10px;
}

.roster li::before {
  content: '';
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
  margin-right: 5px;
  vertical-align: 1px;
}

.log {
  list-style: none;
  margin: 0;
  padding: 10px 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.line {
  animation: arrive var(--t-mid) var(--ease-out);
}

.line p {
  font-size: var(--text-18);
  font-weight: 600;
  line-height: 1.35;
}

.line b {
  margin-right: 8px;
  font-weight: 800;
}

.line b::after {
  content: ' :';
}

.mine p {
  color: var(--board-text);
}

.mine {
  border-left: 3px solid var(--tangerine);
  padding-left: 8px;
}

.fr {
  display: block;
  color: var(--board-muted);
  font-size: var(--text-14);
  margin-top: 2px;
}

abbr {
  text-decoration: underline dotted var(--board-ink);
  text-underline-offset: 4px;
  color: var(--board-ink);
  font-weight: 800;
}

.glossary {
  list-style: none;
  margin: 6px 0 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.glossary li {
  font-size: var(--text-14);
  border: 1px solid var(--board-line);
  border-radius: var(--r-pill);
  padding: 2px 10px;
}

.glossary b {
  color: var(--board-ink);
  margin: 0;
}

.glossary b::after {
  content: none;
}

.typing {
  color: var(--board-muted);
  font-size: var(--text-15);
  font-weight: 600;
}

.typing > span:first-child {
  font-weight: 800;
}

.p0 {
  color: var(--lagoon-bright);
}

.p1 {
  color: var(--sun);
}

.p2 {
  color: var(--board-muted);
}

.me {
  color: var(--tangerine);
}

.dots {
  display: inline-flex;
  gap: 3px;
  margin-left: 4px;
}

.dots i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  animation: blink 1.2s infinite;
}

.dots i:nth-child(2) {
  animation-delay: 0.2s;
}

.dots i:nth-child(3) {
  animation-delay: 0.4s;
}

.reply {
  padding-bottom: env(safe-area-inset-bottom);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.prompt {
  color: var(--muted);
  font-weight: 600;
  font-size: var(--text-15);
}

.sample {
  font-size: var(--text-20);
  font-weight: 800;
}

.sample-fr {
  color: var(--muted);
  font-size: var(--text-15);
}

@keyframes arrive {
  from {
    transform: translateY(8px);
    opacity: 0;
  }
}

@keyframes blink {
  50% {
    opacity: 0.25;
  }
}
</style>
