<script setup lang="ts">
// Progression d'une séance en segments : faits (lagon), en cours (mandarine), à venir.
// `current` compte à partir de 1.
defineProps<{ total: number; current: number }>()
</script>

<template>
  <div class="steps" role="img" :aria-label="`Étape ${current} sur ${total}`">
    <i
      v-for="n in total"
      :key="n"
      :class="{ done: n < current, now: n === current }"
      aria-hidden="true"
    />
  </div>
</template>

<style scoped>
.steps {
  display: flex;
  gap: 6px;
  flex: 1;
}

.steps i {
  flex: 1;
  height: 8px;
  border-radius: var(--r-pill);
  background: var(--sunk);
  transition: background var(--t-mid);
}

.steps i.done {
  background: var(--lagoon);
}

.steps i.now {
  background: var(--tangerine);
}
</style>
