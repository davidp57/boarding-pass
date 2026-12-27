<script setup lang="ts">
// Interrupteur marche/arrêt avec son libellé, sur toute la largeur (cible confortable).
// Usage : <SwitchToggle v-model="sons" label="Sons" hint="Petits bruitages du jeu" />
withDefaults(defineProps<{ label: string; hint?: string }>(), { hint: undefined })
const model = defineModel<boolean>({ required: true })
</script>

<template>
  <button type="button" role="switch" class="switch" :aria-checked="model" @click="model = !model">
    <span class="txt">
      <span class="label">{{ label }}</span>
      <small v-if="hint">{{ hint }}</small>
    </span>
    <span class="track" aria-hidden="true"><i /></span>
  </button>
</template>

<style scoped>
.switch {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 56px;
  padding: 8px 0;
  border: 0;
  background: none;
  text-align: left;
}

.txt {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.label {
  font-weight: 700;
}

small {
  color: var(--muted);
  font-size: var(--text-14);
}

.track {
  flex: none;
  width: 52px;
  height: 32px;
  border-radius: var(--r-pill);
  background: var(--line);
  padding: 3px;
  transition: background var(--t-fast);
}

.track i {
  display: block;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: var(--surface);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
  transition: transform var(--t-fast) var(--ease-out);
}

.switch[aria-checked='true'] .track {
  background: var(--ok);
}

.switch[aria-checked='true'] .track i {
  transform: translateX(20px);
}
</style>
