<script setup lang="ts">
// Réglages « Mon compte et l'app » : mot de passe, autres appareils, export, suppression, puis l'app
// (mise à jour, installation, pages de l'admin, déconnexion).
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'

import { exportProgress } from '@/components/settings/exportProgress'
import UpdateStalled from '@/components/shell/UpdateStalled.vue'
import StorageUsage from '@/components/settings/StorageUsage.vue'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import BpButton from '@/components/ui/BpButton.vue'
import BpCard from '@/components/ui/BpCard.vue'
import ScreenHeader from '@/components/ui/ScreenHeader.vue'
import TextField from '@/components/ui/TextField.vue'
import { toast } from '@/components/ui/toasts'
import { NetworkError } from '@/services/api'
import { canInstall, installed, isIos, promptInstall } from '@/services/pwa/install'
import { applyUpdate, updateAvailable, updateStalled, updating } from '@/services/pwa/register'
import { VERSION_LABEL } from '@/services/version'
import { DeletionUnconfirmed, useAuthStore } from '@/stores/auth'
import { accountErrorMessage } from '@/views/auth/authErrors'
import { MIN_PASSWORD, PASSWORD_HINT } from '@/views/auth/passwordRule'

const auth = useAuthStore()
const router = useRouter()
const version = VERSION_LABEL

// Mot de passe
const passwordSheet = ref(false)
const current = ref('')
const next = ref('')
const passwordError = ref<string | null>(null)
const changing = ref(false)
/** Changé pendant cette visite : le conseil reste affiché, un message qui passe se rate. */
const changed = ref(false)
const passwordReady = computed(() => current.value !== '' && next.value.length >= MIN_PASSWORD)

function openPassword(): void {
  current.value = ''
  next.value = ''
  passwordError.value = null
  passwordSheet.value = true
}
async function changePassword(): Promise<void> {
  if (!passwordReady.value || changing.value) return
  passwordError.value = null
  changing.value = true
  try {
    await auth.changePassword(current.value, next.value)
    passwordSheet.value = false
    changed.value = true
    toast('Mot de passe changé. Tes autres appareils sont déconnectés.', { tone: 'ok' })
  } catch (error) {
    passwordError.value = accountErrorMessage(error, 'password')
  } finally {
    changing.value = false
  }
}

// Autres appareils
const closingOthers = ref(false)
async function logoutOthers(): Promise<void> {
  closingOthers.value = true
  try {
    await auth.logoutOthers()
    toast('Tes autres appareils sont déconnectés.', { tone: 'ok' })
  } catch (error) {
    toast(accountErrorMessage(error, 'logout-others'), { tone: 'bad' })
  } finally {
    closingOthers.value = false
  }
}

// Suppression
const deleteSheet = ref(false)
const deletePassword = ref('')
const deleteError = ref<string | null>(null)
const deleting = ref(false)

function openDelete(): void {
  deletePassword.value = ''
  deleteError.value = null
  deleteSheet.value = true
}
async function deleteAccount(): Promise<void> {
  if (!deletePassword.value || deleting.value) return
  deleteError.value = null
  deleting.value = true
  try {
    await auth.deleteAccount(deletePassword.value)
    deleteSheet.value = false
    await router.replace({ name: 'login' })
    toast('Ton compte est supprimé.', { tone: 'ok' })
  } catch (error) {
    deleteError.value =
      error instanceof DeletionUnconfirmed
        ? "Le serveur n'a pas répondu : je ne sais pas si ton compte est supprimé. L'app revérifie dès que le réseau revient."
        : accountErrorMessage(error, 'delete')
  } finally {
    deleting.value = false
  }
}

// L'app
const ios = isIos()
async function install(): Promise<void> {
  if (await promptInstall()) toast("Boarding Pass est sur ton écran d'accueil.", { tone: 'ok' })
}

const leaving = ref(false)
async function logout(): Promise<void> {
  leaving.value = true
  try {
    await auth.logout()
    await router.replace({ name: 'login' })
  } catch (error) {
    toast(
      error instanceof NetworkError
        ? 'La déconnexion demande le réseau. Réessaie une fois en ligne.'
        : 'La déconnexion a échoué. Réessaie.',
      { tone: 'bad' },
    )
  } finally {
    leaving.value = false
  }
}
</script>

<template>
  <ScreenHeader
    title="Mon compte et l'app"
    :back="{ name: 'settings' }"
    back-label="Retour aux réglages"
  />
  <div class="body">
    <section aria-labelledby="s-account">
      <h2 id="s-account">Mon compte</h2>
      <p class="hint">Connecté en tant que {{ auth.account?.username }}.</p>
      <div class="setting">
        <BpButton variant="ghost" block @click="openPassword">Changer mon mot de passe</BpButton>
        <p v-if="changed" class="hint" role="status">
          <strong>Avant de te déconnecter</strong>, vérifie que ton nouveau mot de passe est bien
          gardé, dans ton gestionnaire ou par écrit.
        </p>
      </div>
      <div class="setting">
        <BpButton variant="ghost" block :loading="closingOthers" @click="logoutOthers">
          Déconnecter mes autres appareils
        </BpButton>
        <p class="hint">Pour un téléphone perdu ou prêté. Celui-ci reste connecté.</p>
      </div>
      <div class="setting">
        <BpButton variant="ghost" block @click="exportProgress">Exporter ma progression</BpButton>
        <p class="hint">Un fichier avec ton profil et tout ce que tu as fait.</p>
      </div>
      <BpButton variant="ghost" block :loading="leaving" @click="logout">Me déconnecter</BpButton>
      <BpButton variant="ghost" block class="danger" @click="openDelete">
        Supprimer mon compte
      </BpButton>
    </section>

    <section aria-labelledby="s-app">
      <h2 id="s-app">L'app</h2>
      <BpCard v-if="updateAvailable" tone="sunk" class="stack">
        <p>Une nouvelle version est prête.</p>
        <UpdateStalled v-if="updateStalled" />
        <BpButton variant="sun" :loading="updating" @click="applyUpdate">{{
          updating ? 'Mise à jour en cours…' : 'Mettre à jour maintenant'
        }}</BpButton>
      </BpCard>
      <BpButton v-if="canInstall" variant="ghost" block @click="install">
        Installer Boarding Pass sur ce téléphone
      </BpButton>
      <p v-else-if="ios && !installed" class="hint">
        Pour l'installer : bouton « Partager » de Safari, puis « Sur l'écran d'accueil ».
      </p>
      <StorageUsage />
      <template v-if="auth.isAdmin">
        <BpButton variant="ghost" block :to="{ name: 'admin' }">Gérer les comptes</BpButton>
        <BpButton variant="ghost" block :to="{ name: 'showcase' }">
          Vitrine du design system
        </BpButton>
        <BpButton variant="ghost" block :to="{ name: 'listen' }">Écoute des voix</BpButton>
      </template>
      <p class="hint">Version {{ version }}.</p>
    </section>
  </div>

  <BottomSheet v-model:open="passwordSheet" title="Changer mon mot de passe">
    <form class="stack" novalidate @submit.prevent="changePassword">
      <p class="muted">Tes autres appareils seront déconnectés. Celui-ci reste connecté.</p>
      <!-- Pour le gestionnaire de mots de passe : il sait quel compte mettre à jour -->
      <input type="text" autocomplete="username" :value="auth.account?.username" hidden readonly />
      <TextField
        v-model="current"
        label="Mot de passe actuel"
        type="password"
        autocomplete="current-password"
        required
      />
      <TextField
        v-model="next"
        label="Nouveau mot de passe"
        type="password"
        autocomplete="new-password"
        :hint="PASSWORD_HINT"
        required
      />
      <p v-if="passwordError" class="error" role="alert">{{ passwordError }}</p>
      <BpButton type="submit" :loading="changing" :disabled="!passwordReady">
        Changer le mot de passe
      </BpButton>
    </form>
  </BottomSheet>

  <BottomSheet v-model:open="deleteSheet" title="Supprimer mon compte ?">
    <form class="stack" novalidate @submit.prevent="deleteAccount">
      <p>
        Ton compte, tes réglages, tes récompenses et toute ta progression seront effacés, ici et sur
        le serveur. <strong>Personne ne pourra les récupérer depuis l'app.</strong>
      </p>
      <p class="muted">Tu veux en garder une trace ? Exporte d'abord ta progression.</p>
      <BpButton variant="ghost" block @click="exportProgress">Exporter ma progression</BpButton>
      <TextField
        v-model="deletePassword"
        label="Ton mot de passe, pour confirmer"
        type="password"
        autocomplete="current-password"
        required
      />
      <p v-if="deleteError" class="error" role="alert">{{ deleteError }}</p>
      <BpButton
        type="submit"
        variant="ghost"
        block
        class="danger"
        :loading="deleting"
        :disabled="!deletePassword"
      >
        Supprimer mon compte pour toujours
      </BpButton>
    </form>
  </BottomSheet>
</template>

<style scoped>
@import './settings.css';

.danger {
  border-color: var(--bad);
  color: var(--bad);
}

.error {
  color: var(--bad);
  font-weight: 700;
}
</style>
