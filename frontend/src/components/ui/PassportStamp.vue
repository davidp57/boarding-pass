<script setup lang="ts">
// Tampon de passeport : double cercle d'encre, texte en capitales (comme l'objet réel), incliné.
// `slam` le fait s'abattre (620 ms) ; la page qui le porte peut trembler (`PassportPage`).
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    title: string
    /** Lignes sous le titre (ville, date). */
    lines?: string[]
    tone?: 'bad' | 'lagoon' | 'visa'
    size?: 'l' | 's'
    /** Inclinaison en degrés. */
    tilt?: number
    slam?: boolean
  }>(),
  { lines: () => [], tone: 'bad', size: 'l', tilt: -14, slam: false },
)

const label = computed(() => [props.title, ...props.lines].join(', '))
</script>

<template>
  <div
    class="stamp"
    :class="[`stamp--${tone}`, `stamp--${size}`, { 'stamp--slam': slam }]"
    :style="{ '--tilt': `${tilt}deg` }"
    role="img"
    :aria-label="`Tampon : ${label}`"
  >
    <div aria-hidden="true">
      <b>{{ title }}</b>
      <small v-for="line in lines" :key="line">{{ line }}</small>
    </div>
  </div>
</template>

<style scoped>
.stamp {
  position: relative;
  justify-self: center;
  width: calc(150px + var(--text-grow) * 4);
  height: calc(150px + var(--text-grow) * 4);
  border-radius: 50%;
  border: 5px solid currentColor;
  display: grid;
  place-items: center;
  text-align: center;
  transform: rotate(var(--tilt));
  font-family: var(--f-display);
  font-weight: 800;
  line-height: 1;
  text-transform: uppercase;
}

.stamp::before {
  content: '';
  position: absolute;
  inset: 7px;
  border-radius: 50%;
  border: 2px solid currentColor;
}

.stamp b {
  display: block;
  font-size: var(--text-25);
  padding: 0 12px;
}

.stamp small {
  display: block;
  font-size: var(--text-15);
  margin-top: 2px;
}

.stamp--bad {
  color: var(--bad);
}

.stamp--lagoon {
  color: var(--lagoon);
}

.stamp--visa {
  color: var(--visa);
}

.stamp--s {
  width: calc(110px + var(--text-grow) * 4);
  height: calc(110px + var(--text-grow) * 4);
  opacity: 0.75;
}

.stamp--s b {
  font-size: var(--text-22);
}

.stamp--s small {
  font-size: var(--text-13);
}

.stamp--slam {
  animation: slam var(--t-slam) var(--ease-out) both;
}

@keyframes slam {
  0% {
    transform: rotate(calc(var(--tilt) - 16deg)) scale(2.6);
    opacity: 0;
  }
  55% {
    transform: rotate(calc(var(--tilt) + 2deg)) scale(0.92);
    opacity: 1;
  }
  75% {
    transform: rotate(calc(var(--tilt) - 1deg)) scale(1.05);
  }
  100% {
    transform: rotate(var(--tilt)) scale(1);
  }
}
</style>
