<script setup lang="ts">
// Bouton du jeu. `primary` (mandarine) et `sun` sont épais et s'enfoncent à l'appui ;
// `ghost` est le bouton secondaire bordé ; `link` est un lien souligné (« Je l'ai dit »).
// Avec `to`, il devient un lien du routeur, avec le même rendu.
import { computed } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'

const props = withDefaults(
  defineProps<{
    variant?: 'primary' | 'sun' | 'ghost' | 'link'
    type?: 'button' | 'submit'
    to?: RouteLocationRaw
    disabled?: boolean
    /** Action en cours : le bouton est désactivé et le dit aux lecteurs d'écran. */
    loading?: boolean
    /** Toute la largeur (par défaut pour `primary` et `sun`). */
    block?: boolean
  }>(),
  { variant: 'primary', type: 'button', disabled: false, loading: false, block: undefined },
)

const isBlock = computed(
  () => props.block ?? (props.variant === 'primary' || props.variant === 'sun'),
)
</script>

<template>
  <RouterLink
    v-if="to && !disabled"
    :to="to"
    class="bp-btn"
    :class="[`bp-btn--${variant}`, { 'bp-btn--block': isBlock }]"
  >
    <slot />
  </RouterLink>
  <button
    v-else
    :type="type"
    class="bp-btn"
    :class="[`bp-btn--${variant}`, { 'bp-btn--block': isBlock }]"
    :disabled="disabled || loading"
    :aria-busy="loading || undefined"
  >
    <slot />
  </button>
</template>

<style scoped>
.bp-btn {
  /* Même rendu en lien : rien à sélectionner, comme tout bouton (base.css) */
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: var(--tap);
  border: 0;
  text-decoration: none;
  text-align: center;
}

.bp-btn--block {
  display: flex;
  width: 100%;
}

.bp-btn--primary,
.bp-btn--sun {
  min-height: var(--tap-main);
  padding: 0 18px;
  border-radius: var(--r-m);
  color: var(--on-bright);
  font-family: var(--f-display);
  font-size: var(--text-22);
  font-weight: 800;
  letter-spacing: 0.02em;
  transition:
    transform var(--t-fast) var(--ease-out),
    box-shadow var(--t-fast);
}

.bp-btn--primary {
  background: var(--tangerine);
  box-shadow: var(--shadow-press);
}

.bp-btn--sun {
  background: var(--sun);
  box-shadow: 0 5px 0 var(--sun-deep);
}

.bp-btn--primary:active:not(:disabled) {
  transform: translateY(4px);
  box-shadow: 0 1px 0 var(--tangerine-deep);
}

.bp-btn--sun:active:not(:disabled) {
  transform: translateY(4px);
  box-shadow: 0 1px 0 var(--sun-deep);
}

.bp-btn--ghost {
  min-height: 48px;
  padding: 0 16px;
  border-radius: var(--r-m);
  border: 2px solid var(--line);
  background: transparent;
  color: var(--ink);
  font-weight: 700;
}

.bp-btn--link {
  padding: 0 4px;
  background: none;
  color: var(--lagoon);
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 4px;
}

.bp-btn:disabled {
  opacity: 0.55;
}

.bp-btn[aria-busy='true'] {
  opacity: 0.8;
}
</style>
