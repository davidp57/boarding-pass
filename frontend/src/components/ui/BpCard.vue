<script setup lang="ts">
// Carte de contenu. `surface` porte l'ombre de billet, `sunk` est une zone en retrait
// (missions, réglages), `outline` une case bordée (stats).
withDefaults(defineProps<{ tone?: 'surface' | 'sunk' | 'outline'; as?: string }>(), {
  tone: 'sunk',
  as: 'div',
})
</script>

<template>
  <component :is="as" class="bp-card" :class="`bp-card--${tone}`">
    <slot />
  </component>
</template>

<style scoped>
.bp-card {
  border-radius: var(--r-m);
  padding: 14px 16px;
}

.bp-card--surface {
  background: var(--surface);
  box-shadow: var(--shadow-ticket);
}

.bp-card--sunk {
  background: var(--sunk);
}

.bp-card--outline {
  border: 2px solid var(--line);
}
</style>
