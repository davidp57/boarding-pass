<script setup lang="ts">
// Calendrier de série : cinq semaines, du lundi au dimanche, jusqu'à la semaine en cours.
// Il montre la série en cours telle que `computeState` la compte (jours joués, jours sauvés par
// un joker), plus les jokers des séries passées. Les jours joués d'une série cassée n'y sont pas :
// `GameState` ne les donne pas.
import { computed } from 'vue'

import type { GameState } from '@/core/state'

import { addDays, dayToDate, plural } from './labels'

const props = defineProps<{ streak: GameState['streak']; today: string }>()

const WEEKS = 5
const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']

/** Jours de la série en cours : joués (`on`) ou sauvés par un joker (`joker`). */
const run = computed(() => {
  const marks = new Map<string, 'on' | 'joker'>()
  const { current, activeToday, jokerDays } = props.streak
  let day = activeToday ? props.today : addDays(props.today, -1)
  let left = current
  // On remonte depuis le dernier jour de la série ; les jokers s'intercalent sans compter
  while (left > 0) {
    if (jokerDays.includes(day)) marks.set(day, 'joker')
    else {
      marks.set(day, 'on')
      left -= 1
    }
    day = addDays(day, -1)
  }
  // Les jokers d'une série passée restent visibles
  for (const joker of jokerDays) if (!marks.has(joker)) marks.set(joker, 'joker')
  return marks
})

const days = computed(() => {
  const weekday = (dayToDate(props.today).getUTCDay() + 6) % 7
  const start = addDays(props.today, -weekday - 7 * (WEEKS - 1))
  return Array.from({ length: WEEKS * 7 }, (_, i) => {
    const day = addDays(start, i)
    return {
      day,
      num: dayToDate(day).getUTCDate(),
      mark: run.value.get(day) ?? null,
      today: day === props.today,
      future: day > props.today,
    }
  })
})

function label(cell: { day: string; mark: 'on' | 'joker' | null; today: boolean }): string {
  const date = dayToDate(cell.day).toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })
  const what = cell.mark === 'on' ? 'joué' : cell.mark === 'joker' ? 'sauvé par un joker' : ''
  return [date, cell.today ? "aujourd'hui" : '', what].filter(Boolean).join(', ')
}

const summary = computed(() => {
  const s = props.streak
  if (s.current === 0) return 'Pas de série en cours : une activité aujourd’hui en lance une.'
  const base = `Série de ${plural(s.current, 'jour')}`
  return s.activeToday
    ? `${base}, aujourd’hui compris.`
    : `${base}. Joue aujourd’hui pour la tenir.`
})
</script>

<template>
  <div class="cal">
    <p class="summary">{{ summary }}</p>
    <div class="grid" role="list" aria-label="Calendrier des cinq dernières semaines">
      <span v-for="(d, i) in WEEKDAYS" :key="i" class="wd" aria-hidden="true">{{ d }}</span>
      <span
        v-for="cell in days"
        :key="cell.day"
        role="listitem"
        class="cell"
        :class="[cell.mark, { today: cell.today, future: cell.future }]"
        :aria-label="label(cell)"
        :title="label(cell)"
        >{{ cell.mark === 'joker' ? 'J' : cell.num }}</span
      >
    </div>
    <ul class="legend" aria-hidden="true">
      <li><i class="on" />Jour joué</li>
      <li><i class="joker" />Joker</li>
      <li><i class="today" />Aujourd’hui</li>
    </ul>
    <p class="joker-state">
      {{
        streak.jokerAvailable
          ? 'Joker de la semaine disponible.'
          : 'Joker de la semaine utilisé : il revient lundi.'
      }}
    </p>
  </div>
</template>

<style scoped>
.cal {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.summary,
.joker-state {
  margin: 0;
  font-weight: 600;
}

.joker-state {
  color: var(--muted);
  font-size: 14px;
}

.grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
}

.wd {
  text-align: center;
  font-size: 13px;
  font-weight: 700;
  color: var(--muted);
}

.cell {
  aspect-ratio: 1;
  display: grid;
  place-items: center;
  border-radius: var(--r-s);
  background: var(--sunk);
  font-family: var(--f-display);
  font-weight: 700;
  font-size: 17px;
  color: var(--muted);
}

.cell.on {
  background: var(--sun);
  color: var(--on-bright);
}

.cell.joker {
  background: transparent;
  border: 2px dashed var(--sun-deep);
  color: var(--ink);
}

.cell.today {
  outline: 3px solid var(--tangerine);
  outline-offset: -3px;
}

.cell.future {
  opacity: 0.4;
}

.legend {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  font-size: 13px;
  color: var(--muted);
}

.legend li {
  display: flex;
  align-items: center;
  gap: 6px;
}

.legend i {
  width: 16px;
  height: 16px;
  border-radius: 5px;
  background: var(--sunk);
}

.legend i.on {
  background: var(--sun);
}

.legend i.joker {
  background: transparent;
  border: 2px dashed var(--sun-deep);
}

.legend i.today {
  outline: 3px solid var(--tangerine);
  outline-offset: -3px;
}
</style>
