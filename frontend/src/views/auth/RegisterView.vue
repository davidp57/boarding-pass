<script setup lang="ts">
// Inscription avec le lien d'invitation (/invitation/<jeton>). Le compte créé est connecté
// tout de suite, puis l'apprenant arrive sur l'accueil.
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import BpButton from '@/components/ui/BpButton.vue'
import TextField from '@/components/ui/TextField.vue'
import { useAuthStore } from '@/stores/auth'

import { authErrorMessage } from './authErrors'

const MIN_PASSWORD = 8

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const token = computed(() => String(route.params.token ?? ''))

const username = ref('')
const password = ref('')
const confirm = ref('')
const error = ref<string | null>(null)
const sending = ref(false)

const mismatch = computed(() => confirm.value.length > 0 && confirm.value !== password.value)
const ready = computed(
  () =>
    username.value.trim().length >= 3 &&
    password.value.length >= MIN_PASSWORD &&
    confirm.value === password.value,
)

async function submit(): Promise<void> {
  if (!ready.value) return
  error.value = null
  sending.value = true
  try {
    await auth.register(token.value, username.value.trim(), password.value)
    await router.replace({ name: 'home' })
  } catch (e) {
    error.value = authErrorMessage(e, 'register')
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <form class="form" novalidate @submit.prevent="submit">
    <h1>Ta carte d'embarquement</h1>
    <p class="lead">Choisis ton identifiant et ton mot de passe : c'est tout.</p>
    <TextField
      v-model="username"
      label="Identifiant"
      autocomplete="username"
      hint="3 à 32 caractères : lettres, chiffres, point, tiret ou soulignement."
      :maxlength="32"
      required
    />
    <TextField
      v-model="password"
      label="Mot de passe"
      type="password"
      autocomplete="new-password"
      :hint="`${MIN_PASSWORD} caractères au moins.`"
      required
    />
    <TextField
      v-model="confirm"
      label="Mot de passe, encore une fois"
      type="password"
      autocomplete="new-password"
      :error="mismatch ? 'Les deux mots de passe ne sont pas les mêmes.' : null"
      required
    />
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <BpButton type="submit" :loading="sending" :disabled="!ready">Créer mon compte</BpButton>
  </form>
</template>

<style scoped>
@import './form.css';
</style>
