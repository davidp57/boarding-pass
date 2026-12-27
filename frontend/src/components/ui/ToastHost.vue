<script setup lang="ts">
// Zone des toasts, annoncée poliment aux lecteurs d'écran. Un appui ferme un toast.
import BpIcon from './BpIcon.vue'
import { dismissToast, toastLayer, toasts } from './toasts'
</script>

<template>
  <Teleport :to="toastLayer()">
    <div class="toasts" role="status" aria-live="polite">
      <TransitionGroup name="toast">
        <button
          v-for="item in toasts"
          :key="item.id"
          type="button"
          class="toast"
          :class="`toast--${item.tone}`"
          @click="dismissToast(item.id)"
        >
          <BpIcon v-if="item.tone === 'ok'" name="check" :size="20" />
          <BpIcon v-else-if="item.tone === 'xp'" name="flame" :size="20" />
          <span>{{ item.text }}</span>
        </button>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<style scoped>
.toasts {
  position: fixed;
  z-index: 50;
  left: 50%;
  bottom: calc(var(--tabbar-h) + 12px + env(safe-area-inset-bottom));
  transform: translateX(-50%);
  width: min(var(--column), 100%);
  padding: 0 var(--gutter);
  display: flex;
  flex-direction: column;
  gap: 8px;
  pointer-events: none;
}

.toast {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: var(--tap);
  padding: 10px 16px;
  border: 0;
  border-radius: var(--r-m);
  background: var(--ink);
  color: var(--bg);
  font-weight: 700;
  text-align: left;
  box-shadow: var(--shadow-ticket);
}

.toast--ok {
  background: var(--ok);
  color: var(--on-state);
}

.toast--bad {
  background: var(--bad);
  color: var(--on-state);
}

.toast--xp {
  background: var(--sun);
  color: var(--on-bright);
  font-family: var(--f-display);
  font-size: var(--text-20);
  font-weight: 800;
}

.toast-enter-active,
.toast-leave-active {
  transition:
    transform var(--t-mid) var(--ease-bounce),
    opacity var(--t-fast);
}

.toast-enter-from,
.toast-leave-to {
  transform: translateY(16px);
  opacity: 0;
}
</style>
