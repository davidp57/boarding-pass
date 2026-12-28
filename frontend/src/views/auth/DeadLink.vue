<script setup lang="ts">
// Lien d'invitation ou de réinitialisation inutilisable : le message, à la place du formulaire.
import BpButton from '@/components/ui/BpButton.vue'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
</script>

<template>
  <div class="form">
    <h1>Ce lien ne marche plus</h1>
    <p role="alert">
      Ce lien a expiré ou a déjà servi. Demande-en un autre à la personne qui gère l'app.
    </p>
    <BpButton v-if="auth.status === 'authenticated'" variant="ghost" block :to="{ name: 'home' }">
      Revenir à l'accueil
    </BpButton>
    <BpButton v-else variant="ghost" block :to="{ name: 'login' }">J'ai déjà un compte</BpButton>
  </div>
</template>

<style scoped>
@import './form.css';
</style>
