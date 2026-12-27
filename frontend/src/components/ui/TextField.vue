<script setup lang="ts">
// Champ de saisie avec son libellé, une aide facultative et un message d'erreur relié au champ.
// Usage : <TextField v-model="name" label="Identifiant" autocomplete="username" />
import { useId } from 'vue'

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
    <input
      :id="id"
      v-model="model"
      :type="type"
      @input="onInput"
      :autocomplete="autocomplete"
      :required="required"
      :minlength="minlength"
      :maxlength="maxlength"
      :inputmode="inputmode"
      autocapitalize="off"
      spellcheck="false"
      :aria-invalid="error ? true : undefined"
      :aria-describedby="error ? `${id}-err` : hint ? `${id}-hint` : undefined"
    />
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
  font-size: 15px;
}

input {
  min-height: 52px;
  padding: 0 14px;
  border-radius: var(--r-m);
  border: 2px solid var(--line);
  background: var(--surface);
  font-size: 17px;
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
  font-size: 14px;
}

.err {
  color: var(--bad);
  font-size: 14px;
  font-weight: 700;
}
</style>
