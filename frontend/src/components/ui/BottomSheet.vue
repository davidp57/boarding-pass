<script setup lang="ts">
// Feuille du bas, modale. Repose sur <dialog> : le navigateur garde le focus dedans, ferme sur
// Échap et rend le focus à l'élément d'origine. Un appui sur le voile la ferme aussi, à condition
// d'y avoir commencé : une sélection de texte qui déborde sur le voile ne ferme rien.
// Usage : <BottomSheet v-model:open="ouverte" title="Choisir une voix">…</BottomSheet>
import { nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'

import IconButton from './IconButton.vue'
import { addToastLayer, removeToastLayer } from './toasts'

defineProps<{ title: string }>()
const open = defineModel<boolean>('open', { default: false })

const dialog = ref<HTMLDialogElement | null>(null)
const titleId = useId()

function sync(value: boolean): void {
  const el = dialog.value
  if (!el) return
  if (value && !el.open) {
    if (typeof el.showModal === 'function') el.showModal()
    else el.setAttribute('open', '')
    addToastLayer(el)
  } else if (!value && el.open) {
    if (typeof el.close === 'function') el.close()
    else el.removeAttribute('open')
  }
  if (!value) removeToastLayer(el)
}

watch(open, (value) => void nextTick(() => sync(value)))
onMounted(() => sync(open.value))
onBeforeUnmount(() => sync(false))

function onClose(): void {
  if (dialog.value) removeToastLayer(dialog.value)
  open.value = false
}

// Un appui dont la cible est la boîte elle-même tombe sur le voile (hors du contenu).
// On exige que l'appui commence et finisse là.
let pressedOnBackdrop = false

function onPointerDown(event: PointerEvent): void {
  pressedOnBackdrop = event.target === dialog.value
}

function onClick(event: MouseEvent): void {
  if (pressedOnBackdrop && event.target === dialog.value) open.value = false
  pressedOnBackdrop = false
}
</script>

<template>
  <dialog
    ref="dialog"
    class="sheet"
    :aria-labelledby="titleId"
    @close="onClose"
    @pointerdown="onPointerDown"
    @click="onClick"
  >
    <div class="sheet-in">
      <div class="grip" aria-hidden="true" />
      <header class="sheet-head">
        <h2 :id="titleId">{{ title }}</h2>
        <IconButton icon="close" label="Fermer" @click="open = false" />
      </header>
      <div class="sheet-body">
        <slot />
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.sheet {
  margin: auto auto 0;
  padding: 0;
  border: 0;
  width: 100%;
  max-width: var(--column);
  max-height: 88svh;
  background: var(--surface);
  color: var(--ink);
  border-radius: var(--r-l) var(--r-l) 0 0;
  box-shadow: 0 -18px 40px -18px rgba(0, 0, 0, 0.5);
}

.sheet[open] {
  animation: rise var(--t-mid) var(--ease-out);
}

.sheet::backdrop {
  background: rgba(21, 16, 31, 0.55);
}

.sheet-in {
  padding: 8px var(--gutter) calc(var(--gutter) + env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.grip {
  align-self: center;
  width: 44px;
  height: 5px;
  border-radius: var(--r-pill);
  background: var(--line);
}

.sheet-head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.sheet-head h2 {
  flex: 1;
  font-size: var(--text-26);
}

.sheet-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

@keyframes rise {
  from {
    transform: translateY(40%);
    opacity: 0;
  }
}
</style>
