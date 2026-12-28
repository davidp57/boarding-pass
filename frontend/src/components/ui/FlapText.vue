<script setup lang="ts">
// Texte en lettres de tableau des départs : chaque lettre bascule à son tour (500 ms, décalage
// de 35 ms) quand `animate` est vrai. Les mots ne se coupent jamais au milieu ; le texte entier
// est lu d'un bloc par les lecteurs d'écran.
import { computed } from 'vue'

const props = withDefaults(defineProps<{ text: string; animate?: boolean }>(), { animate: false })

// Mots, avec la position de chaque lettre dans le texte (pour le décalage de l'animation)
const words = computed(() => {
  let index = 0
  return props.text.split(' ').map((word) => {
    const letters = [...word].map((char) => ({ char, i: index++ }))
    index += 1
    return letters
  })
})
</script>

<template>
  <span class="flap" :class="{ 'flap--anim': animate }">
    <span class="sr-only">{{ text }}</span>
    <template v-for="(word, w) in words" :key="w">
      <span class="word" aria-hidden="true"
        ><span v-for="letter in word" :key="letter.i" :style="{ '--i': letter.i }">{{
          letter.char
        }}</span></span
      >{{ w < words.length - 1 ? ' ' : '' }}
    </template>
  </span>
</template>

<style scoped>
.flap {
  font-family: var(--f-display);
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.word {
  display: inline-block;
  white-space: nowrap;
}

.word > span {
  display: inline-block;
}

.flap--anim .word > span {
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
