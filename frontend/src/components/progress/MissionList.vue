<script setup lang="ts">
// Missions du jour : une ligne par mission, coche verte et texte barré une fois remplie.
import type { MissionProgress } from '@/core/state'

defineProps<{ missions: MissionProgress[] }>()
</script>

<template>
  <ul class="missions">
    <li v-for="mission in missions" :key="mission.id" :class="{ done: mission.done }">
      <span class="chk" aria-hidden="true">{{ mission.done ? '✓' : '' }}</span>
      <span class="txt">{{ mission.label }}</span>
      <span class="prog">
        <span class="sr-only">{{ mission.done ? 'Faite, ' : 'Avancement ' }}</span
        >{{ Math.min(mission.progress, mission.target) }}/{{ mission.target }}
      </span>
    </li>
  </ul>
</template>

<style scoped>
.missions {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

li {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: var(--r-m);
  background: var(--sunk);
  min-height: var(--tap-main);
}

.chk {
  width: calc(28px + var(--text-grow));
  height: calc(28px + var(--text-grow));
  border-radius: 50%;
  border: 3px solid var(--line);
  flex: none;
  display: grid;
  place-items: center;
  font-weight: 800;
  transition: background var(--t-mid) var(--ease-out);
}

.done .chk {
  background: var(--ok);
  border-color: var(--ok);
  color: var(--on-state);
}

.txt {
  flex: 1;
  font-weight: 600;
}

.done .txt {
  text-decoration: line-through;
  color: var(--muted);
}

.prog {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-20);
  color: var(--lagoon);
}
</style>
