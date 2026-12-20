<script setup lang="ts">
// Nouveau mot de passe avec le lien de réinitialisation (/reinitialisation/<jeton>).
// Le lien vient de l'admin ; une fois le mot de passe changé, la session s'ouvre.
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

const password = ref('')
const confirm = ref('')
const error = ref<string | null>(null)
const sending = ref(false)

const mismatch = computed(() => confirm.value.length > 0 && confirm.value !== password.value)
const ready = computed(
  () => password.value.length >= MIN_PASSWORD && confirm.value === password.value,
)

async function submit(): Promise<void> {
  if (!ready.value) return
  error.value = null
  sending.value = true
  try {
    await auth.resetPassword(token.value, password.value)
    await router.replace({ name: 'home' })
  } catch (e) {
    error.value = authErrorMessage(e, 'reset')
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <form class="form" novalidate @submit.prevent="submit">
    <h1>Nouveau mot de passe</h1>
    <p class="lead">Ton ancien mot de passe ne servira plus, sur aucun appareil.</p>
    <TextField
      v-model="password"
      label="Nouveau mot de passe"
      type="password"
      autocomplete="new-password"
      :hint="`${MIN_PASSWORD} caractères au moins.`"
      required
    />
    <TextField
      v-model="confirm"
      label="Encore une fois"
      type="password"
      autocomplete="new-password"
      :error="mismatch ? 'Les deux mots de passe ne sont pas les mêmes.' : null"
      required
    />
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <BpButton type="submit" :loading="sending" :disabled="!ready">Changer le mot de passe</BpButton>
    <RouterLink class="help" :to="{ name: 'login' }">Retour à la connexion</RouterLink>
  </form>
</template>

<style scoped>
@import './form.css';
</style>
