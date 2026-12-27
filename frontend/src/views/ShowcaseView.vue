<script setup lang="ts">
// Vitrine du design system (réservée à l'admin) : chaque composant, avec des données d'exemple,
// en clair ou en sombre. Sert de référence aux sessions qui construisent les écrans et de
// contrôle visuel face à la maquette (design/index.html).
import { onBeforeUnmount, ref } from 'vue'

import BoardingPass from '@/components/ui/BoardingPass.vue'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import BpButton from '@/components/ui/BpButton.vue'
import BpCard from '@/components/ui/BpCard.vue'
import { celebrate } from '@/components/ui/confetti'
import DepartureBoard from '@/components/ui/DepartureBoard.vue'
import PassportPage from '@/components/ui/PassportPage.vue'
import PassportStamp from '@/components/ui/PassportStamp.vue'
import ScreenHeader from '@/components/ui/ScreenHeader.vue'
import SegmentedControl from '@/components/ui/SegmentedControl.vue'
import { useSounds } from '@/components/ui/sounds'
import StepsBar from '@/components/ui/StepsBar.vue'
import StreakBadge from '@/components/ui/StreakBadge.vue'
import { toast } from '@/components/ui/toasts'
import type { DepartureRow } from '@/components/ui/types'
import XpBar from '@/components/ui/XpBar.vue'
import MicButton from '@/components/voice/MicButton.vue'
import SpeakButton from '@/components/voice/SpeakButton.vue'
import { applyAppearance, getAppearance, type Appearance } from '@/design/appearance'

// Le temps de la visite seulement : en partant, l'apparence choisie dans les réglages revient
const scheme = ref<Appearance>(getAppearance())
function setScheme(value: Appearance): void {
  scheme.value = value
  applyAppearance(value)
}
onBeforeUnmount(() => applyAppearance(getAppearance()))

const sounds = useSounds()
const sheet = ref(false)
const xp = ref(160)
const stampKey = ref(0)

const rows = ref<DepartureRow[]>([
  { id: 'travel', code: '102', city: 'Séoul', sub: 'Voyage : aéroport et hôtel', on: true },
  { id: 'sport', code: '204', city: 'Manchester', sub: 'Sport : au stade', on: false },
  { id: 'game', code: '311', city: 'Sanctuary', sub: 'Diablo 4 : le jeu en anglais', on: true },
  { id: 'kdrama', code: '415', city: 'Busan', sub: 'K-dramas', on: false, soon: true },
])
function toggle(id: string): void {
  rows.value = rows.value.map((row) => (row.id === id ? { ...row, on: !row.on } : row))
}

function reward(): void {
  xp.value = Math.min(200, xp.value + 25)
  stampKey.value += 1
  sounds.play('stamp')
  celebrate('big')
  toast('+25 XP', { tone: 'xp' })
}
</script>

<template>
  <ScreenHeader
    title="Vitrine"
    :back="{ name: 'settings-account' }"
    back-label="Retour aux réglages"
  />
  <div class="body">
    <SegmentedControl
      :model-value="scheme"
      label="Thème de couleur"
      :options="[
        { value: 'auto', label: 'Système' },
        { value: 'light', label: 'Clair' },
        { value: 'dark', label: 'Sombre' },
      ]"
      @update:model-value="setScheme"
    />
  </div>

  <header class="hello">
    <div>
      <h2>Hello, you</h2>
      <p>Prête pour l'embarquement ?</p>
    </div>
    <StreakBadge :days="4" />
  </header>
  <BoardingPass
    overlap
    flight="BP 102"
    :from="{ code: 'CDG', name: 'Paris' }"
    :to="{ code: 'ICN', name: 'Séoul' }"
    :fields="[
      { label: 'Passagère', value: 'you' },
      { label: 'Niveau', value: 2 },
      { label: 'Titre', value: 'Voyageuse' },
    ]"
  >
    <div class="xp-row">
      <span>{{ xp }} XP</span><span class="muted">encore {{ 200 - xp }} XP</span>
    </div>
    <XpBar :value="xp" :min="100" :max="200" label="Progression du niveau" />
  </BoardingPass>

  <div class="body after-pass">
    <BpButton @click="reward">Gagner 25 XP</BpButton>
    <BpButton variant="sun" @click="sheet = true">Ouvrir la feuille du bas</BpButton>
    <div class="row">
      <BpButton variant="ghost" @click="toast('Profil enregistré', { tone: 'ok' })">Toast</BpButton>
      <BpButton variant="ghost" @click="sounds.play('ok')">Son</BpButton>
      <BpButton variant="link" @click="celebrate()">Confettis</BpButton>
    </div>

    <h2>Séance</h2>
    <StepsBar :total="5" :current="2" />
    <div class="actions">
      <SpeakButton text="breakfast" />
      <SpeakButton text="breakfast" speed="slow" />
    </div>
    <BpCard tone="sunk">
      <p class="who">Receptionist</p>
      <p lang="en" class="line">Hello! Do you have a reservation?</p>
      <SpeakButton text="Hello! Do you have a reservation?" variant="pill" label="Réécouter" />
    </BpCard>
    <MicButton expected="Yes, I have a reservation for two nights." />

    <h2>Passeport</h2>
    <PassportPage :key="stampKey" :shake="stampKey > 0">
      <PassportStamp title="1er mot" :lines="['14 déc.']" tone="lagoon" size="s" :tilt="9" />
      <PassportStamp title="Check-in" :lines="['Séoul', '20 déc. 2026']" :slam="stampKey > 0" />
    </PassportPage>
    <div class="stats">
      <BpCard tone="outline"><strong>5</strong><span>jours de série</span></BpCard>
      <BpCard tone="outline"><strong>5</strong><span>mots dits</span></BpCard>
      <BpCard tone="outline"><strong>2/3</strong><span>missions</span></BpCard>
    </div>

    <h2>Destinations</h2>
    <DepartureBoard :rows="rows" @toggle="toggle" />
  </div>

  <BottomSheet v-model:open="sheet" title="Feuille du bas">
    <p class="muted">Pour un choix rapide ou un détail, sans quitter l'écran.</p>
    <BpButton @click="sheet = false">Compris</BpButton>
  </BottomSheet>
</template>

<style scoped>
.body {
  padding: 4px var(--gutter) var(--gutter);
  display: flex;
  flex-direction: column;
  gap: var(--gap);
}

.after-pass {
  padding-top: var(--gap);
}

.body h2 {
  font-size: var(--text-26);
  margin-top: 8px;
}

.hello {
  background: var(--tangerine);
  color: var(--on-bright);
  padding: 18px var(--gutter) 70px;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.hello h2 {
  font-size: var(--text-40);
}

.hello p {
  margin-top: 2px;
  font-weight: 600;
}

.xp-row {
  display: flex;
  justify-content: space-between;
  font-weight: 700;
  font-size: var(--text-14);
  margin-bottom: 6px;
}

.muted {
  color: var(--muted);
}

.row {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.who {
  font-weight: 700;
  font-size: var(--text-13);
  color: var(--visa);
}

.line {
  font-size: var(--text-19);
  font-weight: 700;
  line-height: 1.35;
  margin-bottom: 8px;
}

.stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  text-align: center;
}

.stats strong {
  display: block;
  font-family: var(--f-display);
  font-size: var(--text-34);
  line-height: 1;
}

.stats span {
  font-size: var(--text-13);
  color: var(--muted);
  font-weight: 600;
}
</style>
