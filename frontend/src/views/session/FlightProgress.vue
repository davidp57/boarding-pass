<script setup lang="ts">
// Progression de la séance façon vol : un avion part du départ et file vers l'arrivée. Une
// encoche par étape ; l'avion avance aussi à l'intérieur d'une étape (`fraction`).
import { computed } from 'vue'

import BpIcon from '@/components/ui/BpIcon.vue'

const props = defineProps<{
  /** Nom de chaque étape, dans l'ordre. */
  steps: string[]
  /** Étape en cours, à partir de 0. */
  current: number
  /** Avancement dans l'étape en cours, de 0 à 1. */
  fraction: number
  /** Ville d'arrivée (le thème). */
  to: string
}>()

const percent = computed(() => {
  const n = props.steps.length
  if (n === 0) return 0
  const within = Math.min(1, Math.max(0, props.fraction))
  return Math.round(((props.current + within) / n) * 100)
})
const text = computed(
  () =>
    `Étape ${props.current + 1} sur ${props.steps.length} : ${props.steps[props.current] ?? ''}`,
)
</script>

<template>
  <div
    class="flight"
    role="progressbar"
    aria-label="Progression de la séance"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuenow="percent"
    :aria-valuetext="text"
  >
    <div class="ends" aria-hidden="true">
      <span>Départ</span>
      <span class="to">{{ to }}</span>
    </div>
    <div class="track" aria-hidden="true">
      <i class="flown" :style="{ width: `${percent}%` }" />
      <span
        v-for="(_, n) in steps"
        :key="n"
        class="notch"
        :class="{ done: n < current, now: n === current }"
        :style="{ left: `${((n + 1) / steps.length) * 100}%` }"
      />
      <span class="plane" :style="{ left: `${percent}%` }"><BpIcon name="plane" :size="22" /></span>
    </div>
    <p class="now-label" aria-hidden="true">{{ text }}</p>
  </div>
</template>

<style scoped>
.flight {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.ends {
  display: flex;
  justify-content: space-between;
  font-family: var(--f-display);
  font-weight: 700;
  font-size: var(--text-15);
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.ends .to {
  color: var(--tangerine-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-left: 12px;
}

.track {
  position: relative;
  height: 22px;
  margin: 0 11px;
}

.track::before {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  border-top: 3px dashed var(--line);
  transform: translateY(-50%);
}

.flown {
  position: absolute;
  left: 0;
  top: 50%;
  height: 4px;
  border-radius: var(--r-pill);
  background: linear-gradient(90deg, var(--lagoon), var(--lagoon-bright));
  transform: translateY(-50%);
  transition: width var(--t-mid) var(--ease-out);
}

.notch {
  position: absolute;
  top: 50%;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--surface);
  border: 2px solid var(--line);
  transform: translate(-50%, -50%);
}

.notch.done {
  background: var(--lagoon);
  border-color: var(--lagoon);
}

.notch.now {
  border-color: var(--tangerine);
}

.plane {
  position: absolute;
  top: 50%;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: var(--tangerine);
  color: var(--on-bright);
  transform: translate(-50%, -50%) rotate(45deg);
  transition: left var(--t-mid) var(--ease-out);
}

.now-label {
  margin: 2px 0 0;
  font-size: var(--text-13);
  font-weight: 700;
  color: var(--muted);
}
</style>
