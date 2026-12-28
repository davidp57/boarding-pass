<script setup lang="ts">
// Nouveau mot de passe avec le lien de réinitialisation (/reinitialisation/<jeton>), vérifié à
// l'ouverture de l'écran.
// Le lien vient de l'admin ; une fois le mot de passe changé, la session s'ouvre.
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import BpButton from '@/components/ui/BpButton.vue'
import TextField from '@/components/ui/TextField.vue'
import { authApi } from '@/services/api'
import { useAuthStore } from '@/stores/auth'

import { authErrorMessage } from './authErrors'
import DeadLink from './DeadLink.vue'
import { MIN_PASSWORD, PASSWORD_HINT } from './passwordRule'
import { useLinkCheck } from './useLinkCheck'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const token = computed(() => String(route.params.token ?? ''))
const link = useLinkCheck(() => authApi.checkResetLink(token.value))

const password = ref('')
const error = ref<string | null>(null)
const sending = ref(false)

const ready = computed(() => password.value.length >= MIN_PASSWORD)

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
  <p v-if="link === 'checking'" class="lead" role="status">Je vérifie ton lien…</p>
  <DeadLink v-else-if="link === 'dead'" />
  <form v-else class="form" novalidate @submit.prevent="submit">
    <h1>Nouveau mot de passe</h1>
    <p class="lead">Ton ancien mot de passe ne servira plus, sur aucun appareil.</p>
    <TextField
      v-model="password"
      label="Nouveau mot de passe"
      type="password"
      autocomplete="new-password"
      :hint="PASSWORD_HINT"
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
