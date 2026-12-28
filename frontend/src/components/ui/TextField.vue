<script setup lang="ts">
// Champ de saisie avec son libellé, une aide facultative et un message d'erreur relié au champ.
// Usage : <TextField v-model="name" label="Identifiant" autocomplete="username" />
// Un champ `type="password"` porte un bouton qui montre ce qu'on tape.
import { computed, nextTick, ref, useId } from 'vue'

import BpIcon from './BpIcon.vue'

const props = withDefaults(
  defineProps<{
    label: string
    type?: 'text' | 'password' | 'number' | 'search'
    autocomplete?: string
    hint?: string
    error?: string | null
    required?: boolean
    minlength?: number
    maxlength?: number
    inputmode?: 'text' | 'numeric'
  }>(),
  {
    type: 'text',
    autocomplete: 'off',
    hint: undefined,
    error: null,
    required: false,
    minlength: undefined,
    maxlength: undefined,
    inputmode: undefined,
  },
)

const model = defineModel<string>({ default: '' })
const id = useId()

const input = ref<HTMLInputElement | null>(null)
const revealed = ref(false)
const shownType = computed(() =>
  props.type === 'password' && revealed.value ? 'text' : props.type,
)

/** Montre ou cache le mot de passe ; le curseur reste où il est (Safari le renvoie au début). */
async function toggleReveal(): Promise<void> {
  const field = input.value
  const { selectionStart, selectionEnd } = field ?? {}
  revealed.value = !revealed.value
  await nextTick()
  if (field && document.activeElement === field)
    field.setSelectionRange(selectionStart ?? null, selectionEnd ?? null)
}

/**
 * `v-model` attend la fin d'un mot que le clavier compose encore, ce que font des claviers
 * d'Android : une recherche doit répondre à chaque lettre.
 */
function onInput(event: Event): void {
  if (props.type === 'search') model.value = (event.target as HTMLInputElement).value
}
</script>

<template>
  <div class="field" :class="{ 'field--error': error }">
    <label :for="id">{{ label }}</label>
    <div class="box" :class="{ 'box--reveal': type === 'password' }">
      <input
        :id="id"
        ref="input"
        v-model="model"
        :type="shownType"
        @input="onInput"
        :autocomplete="autocomplete"
        :required="required"
        :minlength="minlength"
        :maxlength="maxlength"
        :inputmode="inputmode"
        autocapitalize="off"
        autocorrect="off"
        spellcheck="false"
        :aria-invalid="error ? true : undefined"
        :aria-describedby="error ? `${id}-err` : hint ? `${id}-hint` : undefined"
      />
      <!-- `mousedown` annulé : le champ garde le focus, et le téléphone son clavier -->
      <button
        v-if="type === 'password'"
        type="button"
        class="reveal"
        aria-label="Afficher le mot de passe"
        :aria-pressed="revealed"
        :aria-controls="id"
        @mousedown.prevent
        @click="toggleReveal"
      >
        <BpIcon :name="revealed ? 'eye-off' : 'eye'" :size="24" />
      </button>
    </div>
    <p v-if="error" :id="`${id}-err`" class="err">{{ error }}</p>
    <p v-else-if="hint" :id="`${id}-hint`" class="hint">{{ hint }}</p>
  </div>
</template>

<style scoped>
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

label {
  font-weight: 700;
  font-size: var(--text-15);
}

.box {
  position: relative;
  display: flex;
}

.box--reveal input {
  padding-right: 56px;
}

.reveal {
  position: absolute;
  inset: 0 2px 0 auto;
  width: 50px;
  display: grid;
  place-items: center;
  border: 0;
  background: transparent;
  color: var(--muted);
}

.reveal[aria-pressed='true'] {
  color: var(--visa);
}

input {
  flex: 1;
  min-width: 0;
  min-height: 52px;
  padding: 0 14px;
  border-radius: var(--r-m);
  border: 2px solid var(--line);
  background: var(--surface);
  font-size: var(--text-17);
}

input:focus-visible {
  outline: none;
  border-color: var(--visa);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--visa) 30%, transparent);
}

.field--error input {
  border-color: var(--bad);
}

.hint {
  color: var(--muted);
  font-size: var(--text-14);
}

.err {
  color: var(--bad);
  font-size: var(--text-14);
  font-weight: 700;
}
</style>
