<script setup lang="ts">
// Bilan de séance (maquette, écran 4) : l'XP gagnée qui défile, le niveau, les tampons obtenus,
// la série, les mots dits, les missions avancées, puis le détail des étapes.
// Aucune règle de jeu ici : les chiffres viennent de `sessionReport` (`core/session`) ; l'écran
// ne choisit que la présentation (tampon de repli, animation du compteur).
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import { BADGE_LABELS } from '@/components/progress/labels'
import BpButton from '@/components/ui/BpButton.vue'
import PassportPage from '@/components/ui/PassportPage.vue'
import PassportStamp from '@/components/ui/PassportStamp.vue'
import XpBar from '@/components/ui/XpBar.vue'
import type { SessionReport } from '@/core/session'
import { prefersReducedMotion } from '@/design/motion'

export interface SummaryLine {
  label: string
  xp: number
}

const props = defineProps<{
  report: SessionReport
  /** Toutes les étapes faites ; sinon, séance interrompue. */
  finished: boolean
  lines: SummaryLine[]
  wordsSaid: number
  /** Ville de la séance, pour le tampon quand aucun tampon neuf n'est tombé. */
  place: string
  /** Résumé d'une ligne : « 9 minutes, 5 mots dits, une scène jouée ». */
  subtitle: string
  /** Une nouvelle version de l'app s'installe : la page va se recharger. */
  updating?: boolean
}>()

const emit = defineEmits<{ leave: [] }>()

const shown = ref(0)
let timer: ReturnType<typeof setInterval> | undefined

onMounted(() => {
  const target = props.report.xpGained
  if (prefersReducedMotion() || target === 0) {
    shown.value = target
    return
  }
  // Le compteur monte en une seconde environ, quelle que soit l'XP gagnée
  const stepXp = Math.max(1, Math.ceil(target / 36))
  timer = setInterval(() => {
    shown.value = Math.min(target, shown.value + stepXp)
    if (shown.value === target) clearInterval(timer)
  }, 28)
})
onBeforeUnmount(() => clearInterval(timer))

const date = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
const stamps = computed(() =>
  props.report.newBadges.length > 0
    ? props.report.newBadges.map((badge) => ({
        title: BADGE_LABELS[badge.id].stamp,
        lines: [date],
      }))
    : [{ title: props.finished ? 'Séance' : 'Escale', lines: [props.place, date] }],
)

const level = computed(() => props.report.level)
</script>

<template>
  <section class="summary" aria-labelledby="summary-title">
    <header class="head">
      <h1 id="summary-title">{{ finished ? 'Séance bouclée !' : 'Séance interrompue' }}</h1>
      <p>{{ subtitle }}</p>
      <p class="gain" aria-hidden="true">+{{ shown }} XP</p>
      <p class="sr-only">{{ report.xpGained }} XP gagnés</p>
      <p v-if="!finished" class="note">Ce que tu as fait est gardé : tes XP sont à toi.</p>
    </header>

    <div class="body">
      <div class="lvl">
        <div class="lvl-row">
          <strong>Niveau {{ level.number }}</strong>
          <span>{{ level.xpInLevel }} / {{ level.xpPerLevel }} XP</span>
        </div>
        <XpBar
          :value="level.xpInLevel"
          :max="level.xpPerLevel"
          label="Progression du niveau"
          :value-text="`${level.xpInLevel} XP sur ${level.xpPerLevel}`"
        />
        <p v-if="report.levelUp" class="levelup">
          Nouveau titre <span>{{ level.title }}</span>
        </p>
      </div>

      <PassportPage shake label="Page du passeport">
        <PassportStamp
          v-for="(stamp, n) in stamps"
          :key="stamp.title"
          :title="stamp.title"
          :lines="stamp.lines"
          :tone="n % 2 === 0 ? 'bad' : 'lagoon'"
          :tilt="n % 2 === 0 ? -14 : 9"
          slam
        />
      </PassportPage>

      <div class="stats">
        <div class="stat">
          <strong>{{ report.streak.current }}</strong
          ><span>{{ report.streak.current > 1 ? 'jours de série' : 'jour de série' }}</span>
        </div>
        <div class="stat">
          <strong>{{ wordsSaid }}</strong
          ><span>{{ wordsSaid > 1 ? 'mots dits' : 'mot dit' }}</span>
        </div>
        <div class="stat">
          <strong>{{ report.missionsDone }}/{{ report.missionsTotal }}</strong
          ><span>missions</span>
        </div>
      </div>

      <section v-if="report.missions.length" aria-labelledby="missions-title">
        <h2 id="missions-title">Missions avancées</h2>
        <ul class="lines">
          <li v-for="mission in report.missions" :key="mission.id">
            <span>{{ mission.label }}</span>
            <b :class="{ ok: mission.done }"
              >{{ mission.done ? '✓' : `${mission.progress}/${mission.target}` }}
            </b>
          </li>
        </ul>
      </section>

      <section v-if="lines.length" aria-labelledby="steps-title">
        <h2 id="steps-title">Étapes</h2>
        <ul class="lines">
          <li v-for="(line, n) in lines" :key="n">
            <span>{{ line.label }}</span
            ><b>+{{ line.xp }}</b>
          </li>
        </ul>
      </section>

      <div class="thumb-foot">
        <BpButton block :loading="updating" @click="emit('leave')">{{
          updating ? 'Mise à jour en cours…' : 'Retour à l’accueil'
        }}</BpButton>
      </div>
    </div>
  </section>
</template>

<style scoped>
.summary {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.head {
  background: var(--visa-head);
  color: #fff;
  padding: 22px var(--gutter) 26px;
  text-align: center;
}

.head h1 {
  font-size: var(--text-44);
}

.head p {
  margin: 4px 0 0;
  font-weight: 600;
  opacity: 0.9;
}

.head .gain {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-76);
  line-height: 1;
  color: var(--sun);
  margin-top: 6px;
  opacity: 1;
  font-variant-numeric: tabular-nums;
}

.head .note {
  font-size: var(--text-15);
}

.body {
  display: flex;
  flex-direction: column;
  gap: var(--gap);
  padding: 18px var(--gutter) 24px;
}

h2 {
  font-size: var(--text-22);
  margin-bottom: 4px;
}

.lvl {
  border-radius: var(--r-m);
  background: var(--sunk);
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.lvl-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
}

.lvl-row strong {
  font-family: var(--f-display);
  font-size: var(--text-22);
}

.lvl-row span {
  white-space: nowrap;
  color: var(--muted);
  font-weight: 600;
}

.levelup {
  margin: 2px 0 0;
  display: flex;
  align-items: center;
  gap: 10px;
  font-weight: 700;
}

.levelup span {
  background: var(--sun);
  color: var(--on-bright);
  border-radius: var(--r-pill);
  padding: 4px 12px;
  font-family: var(--f-display);
  font-size: var(--text-20);
  font-weight: 800;
}

.stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.stat {
  border-radius: var(--r-m);
  border: 2px solid var(--line);
  padding: 12px;
  text-align: center;
}

.stat strong {
  display: block;
  font-family: var(--f-display);
  font-size: var(--text-34);
  line-height: 1;
}

.stat span {
  font-size: var(--text-13);
  color: var(--muted);
  font-weight: 600;
}

.lines {
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--text-15);
}

.lines li {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 0;
  border-bottom: 1px dashed var(--line);
}

.lines b {
  font-family: var(--f-display);
  font-size: var(--text-20);
  color: var(--lagoon);
  white-space: nowrap;
}

.lines b.ok {
  color: var(--ok);
}
</style>
