<script setup lang="ts">
// Page de passeport lignée qui accueille les tampons (deux colonnes).
// `shake` la fait trembler juste après l'impact d'un tampon `slam`.
withDefaults(defineProps<{ label?: string; shake?: boolean }>(), {
  label: 'Page du passeport',
  shake: false,
})
</script>

<template>
  <div class="passport" :class="{ 'passport--shake': shake }" role="group" :aria-label="label">
    <slot />
  </div>
</template>

<style scoped>
.passport {
  position: relative;
  border-radius: var(--r-m);
  background: var(--passport);
  padding: 16px;
  min-height: 200px;
  display: grid;
  /* Deux tampons de front, un seul quand le texte est grand */
  grid-template-columns: repeat(auto-fill, minmax(calc(112px + var(--text-grow) * 6), 1fr));
  gap: 12px;
  align-items: center;
  overflow: hidden;
}

.passport::before {
  content: '';
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(
    0deg,
    transparent 0 26px,
    light-dark(rgba(106, 53, 207, 0.08), rgba(183, 155, 255, 0.08)) 26px 27px
  );
  pointer-events: none;
}

.passport--shake {
  animation: shake 300ms 340ms;
}

@keyframes shake {
  25% {
    transform: translate(-3px, 2px);
  }
  50% {
    transform: translate(3px, -2px);
  }
  75% {
    transform: translate(-2px, 1px);
  }
}
</style>
