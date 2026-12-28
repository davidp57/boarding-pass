<script setup lang="ts">
// Inscription avec le lien d'invitation (/invitation/<jeton>), vérifié à l'ouverture de l'écran.
// Le compte créé est connecté tout de suite ; l'accueil mène au parcours de bienvenue (`router`).
// Avec une session déjà ouverte, l'écran prévient avant de montrer le formulaire.
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import BpButton from '@/components/ui/BpButton.vue'
import TextField from '@/components/ui/TextField.vue'
import { accorder } from '@/core/state'
import { authApi } from '@/services/api'
import { useAuthStore } from '@/stores/auth'
import { useProfileStore } from '@/stores/profile'

import { authErrorMessage } from './authErrors'
import DeadLink from './DeadLink.vue'
import { MIN_PASSWORD, PASSWORD_HINT } from './passwordRule'
import { useLinkCheck } from './useLinkCheck'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const token = computed(() => String(route.params.token ?? ''))
const link = useLinkCheck(() => authApi.checkInvitation(token.value))

// Relevé à l'ouverture : l'inscription ouvre la session du nouveau compte, sans rien à demander
const signedInAs = ref(auth.status === 'authenticated' ? auth.account?.username : undefined)
const connected = computed(() =>
  accorder('{connecté|connectée|connecté·e}', useProfileStore().profile?.genre ?? 'neutre'),
)

const username = ref('')
const password = ref('')
const error = ref<string | null>(null)
const sending = ref(false)

const ready = computed(
  () => username.value.trim().length >= 3 && password.value.length >= MIN_PASSWORD,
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
  <p v-if="link === 'checking'" class="lead" role="status">Je vérifie ton lien…</p>
  <DeadLink v-else-if="link === 'dead'" />
  <div v-else-if="signedInAs" class="form">
    <h1>Un autre compte ?</h1>
    <p>Tu es {{ connected }} en tant que {{ signedInAs }}. Créer un autre compte ?</p>
    <p class="lead">Cet appareil passera alors sur le nouveau compte.</p>
    <BpButton :to="{ name: 'home' }">Revenir à l'accueil</BpButton>
    <BpButton variant="ghost" block @click="signedInAs = undefined">
      Créer un autre compte
    </BpButton>
  </div>
  <form v-else class="form" novalidate @submit.prevent="submit">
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
      :hint="PASSWORD_HINT"
      required
    />
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <BpButton type="submit" :loading="sending" :disabled="!ready">Créer mon compte</BpButton>
  </form>
</template>

<style scoped>
@import './form.css';
</style>
