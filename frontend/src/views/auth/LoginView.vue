<script setup lang="ts">
// Connexion. Après succès, retour à la page demandée (`?redirect=`), sinon à l'accueil.
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import BpButton from '@/components/ui/BpButton.vue'
import TextField from '@/components/ui/TextField.vue'
import { redirectTarget } from '@/router'
import { useAuthStore } from '@/stores/auth'

import { authErrorMessage } from './authErrors'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const username = ref('')
const password = ref('')
const error = ref<string | null>(null)
const sending = ref(false)

async function submit(): Promise<void> {
  error.value = null
  sending.value = true
  try {
    await auth.login(username.value.trim(), password.value)
    await router.replace(redirectTarget(route))
  } catch (e) {
    error.value = authErrorMessage(e, 'login')
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <form class="form" novalidate @submit.prevent="submit">
    <h1>Embarquement</h1>
    <TextField v-model="username" label="Identifiant" autocomplete="username" required />
    <TextField
      v-model="password"
      label="Mot de passe"
      type="password"
      autocomplete="current-password"
      required
    />
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <BpButton type="submit" :loading="sending" :disabled="!username || !password">
      Me connecter
    </BpButton>
    <p class="help">Mot de passe oublié ? Demande un lien à la personne qui gère l'app.</p>
    <p class="help">Tu gères l'app ? La commande de secours est dans le README du dépôt.</p>
    <p class="help">
      Pas encore de compte ? Demande un lien d'invitation à la personne qui gère l'app.
    </p>
  </form>
</template>

<style scoped>
@import './form.css';
</style>
