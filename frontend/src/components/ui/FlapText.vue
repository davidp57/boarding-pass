<script setup lang="ts">
// Texte en lettres de tableau des départs : chaque lettre bascule à son tour (500 ms, décalage
// de 35 ms) quand `animate` est vrai. Le texte entier reste lu d'un bloc par les lecteurs d'écran.
import { computed } from 'vue'

const props = withDefaults(defineProps<{ text: string; animate?: boolean }>(), { animate: false })
const letters = computed(() => [...props.text])
</script>

<template>
  <span class="flap" :class="{ 'flap--anim': animate }">
    <span class="sr-only">{{ text }}</span>
    <span v-for="(letter, i) in letters" :key="i" aria-hidden="true" :style="{ '--i': i }">{{
      letter === ' ' ? '\u00a0' : letter
    }}</span>
  </span>
</template>

<style scoped>
.flap {
  font-family: var(--f-display);
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.flap > span[aria-hidden] {
  display: inline-block;
}

.flap--anim > span[aria-hidden] {
  animation: flip 500ms var(--ease-out) both;
  animation-delay: calc(var(--i) * 35ms);
}

@keyframes flip {
  0% {
    transform: rotateX(90deg);
    opacity: 0.2;
  }
  60% {
    transform: rotateX(-20deg);
    opacity: 1;
  }
  100% {
    transform: none;
  }
}
</style>
