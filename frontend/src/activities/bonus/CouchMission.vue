<script setup lang="ts">
// Mission canapé (BIZ-013). Avant une activité à deux dans la vraie vie, la carte du jour donne
// 5 expressions du thème à placer pendant l'activité. L'apprenant les révise une fois à voix haute,
// chacune dans sa phrase d'exemple (BIZ-044 : le micro reconnaît mal une expression seule),
// garde la carte à l'écran pendant l'activité (écran maintenu allumé par l'API Wake Lock quand
// le navigateur la fournit), puis passe le téléphone : le partenaire coche ce qu'il a entendu.
// Fin : `couch_completed` avec les mots cochés ; seule la première mission du jour compte.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import PronText from '@/components/themes/PronText.vue'
import BpButton from '@/components/ui/BpButton.vue'
import { drawCouchCard } from '@/core/bonus'
import { utterance } from '@/core/sentence'
import { dayOf } from '@/core/state'
import { useAuthStore } from '@/stores/auth'
import { useGameStore } from '@/stores/game'
import type { Word } from '@/types/generated/theme'
import type { Theme } from '@/core/levels'

import MarkedText from '../MarkedText.vue'
import SentenceMic from '../SentenceMic.vue'
import SentenceText from '../SentenceText.vue'
import { pronLevel, useActivity, type ActivityResult } from '../shared'
import { useWakeLock } from '@/services/pwa/wakeLock'

const props = defineProps<{ theme: Theme }>()
const emit = defineEmits<{ progress: [current: number, total: number]; done: [ActivityResult] }>()

const { fr, record, cheer, finale } = useActivity()
const game = useGameStore()
const auth = useAuthStore()
const wake = useWakeLock()

const mission = props.theme.couchMission!
const wordsById = new Map(props.theme.words.map((w) => [w.id, w]))

/** Carte du jour : la même sur tous les appareils du profil ; figée une fois la mission lancée. */
function drawCard(): Word[] {
  const day = game.today ?? dayOf(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone)
  const profileId = auth.account ? String(auth.account.id) : 'local'
  const ids = drawCouchCard(props.theme, profileId, day) ?? []
  return ids.map((id) => wordsById.get(id)).filter((w): w is Word => w !== undefined)
}
const card = ref<Word[]>(drawCard())
const total = card.value.length + 2

/** Déjà comptée aujourd'hui pour ce thème : on peut rejouer, sans XP. */
const alreadyDone = computed(() => game.state?.bonus.couchDoneToday.includes(props.theme.id))

const phase = ref<'intro' | 'review' | 'live' | 'check' | 'ended'>('intro')
/** Phrase en cours de révision. */
const index = ref(0)
const missing = ref<readonly number[]>([])
const heard = ref<string[]>([])
const current = computed(() => card.value[index.value])

function start(): void {
  // Le profil a pu finir de charger depuis l'ouverture : la carte se tire au lancement
  card.value = drawCard()
  phase.value = 'review'
  void wake.acquire()
}

function nextPhrase(): void {
  cheer()
  if (index.value + 1 < card.value.length) {
    index.value += 1
    emit('progress', index.value + 1, total)
  } else {
    phase.value = 'live'
    emit('progress', card.value.length + 1, total)
  }
}

function toCheck(): void {
  phase.value = 'check'
  wake.release()
  emit('progress', total, total)
}

async function finish(): Promise<void> {
  if (phase.value === 'ended') return
  phase.value = 'ended'
  const ids = card.value.map((w) => w.id).filter((id) => heard.value.includes(id))
  await record('couch_completed', { themeId: props.theme.id, heard: ids })
  finale()
  emit('done', {
    summary: `${ids.length} ${ids.length > 1 ? 'phrases entendues' : 'phrase entendue'} sur ${card.value.length}`,
  })
}

onMounted(() => emit('progress', 1, total))
onBeforeUnmount(() => wake.release())
</script>

<template>
  <div class="couch">
    <article class="card" :class="{ big: phase === 'live' }" aria-labelledby="h-card">
      <header class="card-head">
        <p class="kicker">Mission canapé</p>
        <h2 id="h-card">{{ mission.activity }}</h2>
      </header>
      <ol class="phrases">
        <li
          v-for="(word, n) in card"
          :key="word.id"
          :class="{
            now: phase === 'review' && n === index,
            done: phase === 'review' && n < index,
          }"
        >
          <!-- Une expression qui se dit seule n'a pas d'exemple dessous : elle se marque ici -->
          <span class="en" lang="en"
            ><MarkedText
              :parts="[{ text: word.en }]"
              :missing="word === current && !utterance(word).parts ? missing : []"
          /></span>
          <span class="fr">{{ fr(word.fr) }}</span>
          <PronText v-if="phase === 'live'" :text="word.pron" :level="pronLevel(theme, word.id)" />
        </li>
      </ol>
    </article>

    <div v-if="phase === 'intro'" class="panel thumb-foot thumb-foot--tall">
      <p>
        Pendant l'activité, place ces 5 phrases en anglais. À la fin, ton ou ta partenaire coche
        celles qu'il ou elle a entendues : chacune rapporte de l'XP.
      </p>
      <p v-if="alreadyDone" class="note">
        La mission de ce thème a déjà compté aujourd'hui : tu peux la rejouer, sans XP.
      </p>
      <BpButton @click="start">Réviser la carte</BpButton>
    </div>

    <div v-else-if="phase === 'review' && current" class="panel say thumb-foot thumb-foot--tall">
      <p v-if="!utterance(current).parts" class="step">Dis-la une fois, à voix haute.</p>
      <div v-else class="example">
        <p class="step">Dis toute la phrase d'exemple, une fois :</p>
        <SentenceText class="example-en" :word="current" :missing="missing" />
        <p class="example-fr">{{ fr(current.example.fr) }}</p>
      </div>
      <SentenceMic
        v-model:missing="missing"
        :word="current"
        @result="(r) => r.ok && nextPhrase()"
        @said="nextPhrase"
      />
    </div>

    <div v-else-if="phase === 'live'" class="panel thumb-foot">
      <p class="wake" :data-wake="wake.status.value">
        {{
          wake.status.value === 'on'
            ? "L'écran reste allumé : garde la carte sous les yeux."
            : "Ton téléphone peut se mettre en veille : touche l'écran de temps en temps."
        }}
      </p>
      <BpButton @click="toCheck">L'activité est finie</BpButton>
    </div>

    <form v-else-if="phase === 'check'" class="panel check" @submit.prevent="finish">
      <fieldset>
        <legend>
          <span class="handoff">Passe le téléphone à ton ou ta partenaire.</span>
          Quelles phrases as-tu entendues ?
        </legend>
        <label v-for="word in card" :key="word.id" class="tick">
          <input v-model="heard" type="checkbox" :value="word.id" />
          <span class="en" lang="en">{{ word.en }}</span>
        </label>
      </fieldset>
      <div class="thumb-foot">
        <BpButton type="submit">
          Valider ({{ heard.length }} {{ heard.length > 1 ? 'entendues' : 'entendue' }})
        </BpButton>
      </div>
    </form>
  </div>
</template>

<style scoped>
.couch {
  display: flex;
  flex-direction: column;
  gap: 16px;
  flex: 1;
}

/* La carte de mission : un ticket à garder sous les yeux pendant la partie */
.card {
  background: var(--surface);
  border-radius: var(--r-l);
  box-shadow: var(--shadow-ticket);
  border: 2px solid var(--line);
  overflow: hidden;
}

.card-head {
  background: var(--board);
  color: var(--board-text);
  padding: 14px 18px 16px;
  border-bottom: 3px dashed var(--board-ink);
}

.kicker {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-18);
  color: var(--board-ink);
}

.card-head h2 {
  font-size: var(--text-26);
  line-height: 1.05;
}

.phrases {
  list-style: none;
  margin: 0;
  padding: 6px 18px 10px;
  counter-reset: phrase;
}

.phrases li {
  counter-increment: phrase;
  display: grid;
  grid-template-columns: 30px 1fr;
  column-gap: 8px;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
}

.phrases li:last-child {
  border-bottom: 0;
}

.phrases li::before {
  content: counter(phrase);
  grid-row: span 3;
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-26);
  line-height: 1;
  color: var(--visa);
}

.phrases .en {
  font-size: var(--text-20);
  font-weight: 800;
}

.phrases .fr,
.phrases :deep(.pron) {
  color: var(--muted);
  font-size: var(--text-15);
}

.phrases .now {
  background: var(--me-bubble);
  margin: 0 -18px;
  padding-left: 18px;
  padding-right: 18px;
}

.phrases .done::before {
  content: '✓';
  color: var(--ok);
}

.card.big .en {
  font-size: var(--text-26);
}

.panel {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  font-size: var(--text-17);
}

.say {
  align-items: center;
}

.step {
  font-weight: 700;
  color: var(--muted);
}

.example {
  align-self: stretch;
  text-align: center;
}

.example-en {
  font-size: var(--text-20);
  font-weight: 700;
  line-height: 1.25;
}

.example-fr {
  color: var(--muted);
  font-size: var(--text-15);
}

.note {
  font-size: var(--text-15);
  color: var(--muted);
  border-left: 3px solid var(--sun);
  padding-left: 10px;
}

.wake {
  font-weight: 700;
  text-align: center;
}

.wake[data-wake='on'] {
  color: var(--ok);
}

.check fieldset {
  border: 0;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 10px;
}

.check legend {
  font-weight: 700;
  margin-bottom: 8px;
  font-size: var(--text-18);
}

.handoff {
  display: block;
  font-family: var(--f-display);
  font-size: var(--text-26);
  line-height: 1.05;
  color: var(--visa);
  margin-bottom: 4px;
}

.tick {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: var(--tap-main);
  padding: 8px 14px;
  border: 2px solid var(--line);
  border-radius: var(--r-m);
  background: var(--surface);
}

.tick:has(input:checked) {
  border-color: var(--ok);
  background: var(--sunk);
}

.tick input {
  width: 26px;
  height: 26px;
  accent-color: var(--ok);
  flex: none;
}

.tick .en {
  font-size: var(--text-19);
  font-weight: 800;
}
</style>
