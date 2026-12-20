<script setup lang="ts">
// Page admin minimale : liste des comptes, lien d'invitation, lien de réinitialisation.
// Un lien n'est montré qu'une fois (le serveur ne le redonne pas) : on l'affiche dans une
// feuille du bas, avec « Copier » et, sur téléphone, « Partager ».
import { onMounted, ref } from 'vue'

import BottomSheet from '@/components/ui/BottomSheet.vue'
import BpButton from '@/components/ui/BpButton.vue'
import BpCard from '@/components/ui/BpCard.vue'
import ScreenHeader from '@/components/ui/ScreenHeader.vue'
import { toast } from '@/components/ui/toasts'
import { adminApi, NetworkError, type Account, type Invitation } from '@/services/api'

interface ShownLink {
  title: string
  help: string
  url: string
  expiresAt: string
}

const users = ref<Account[]>([])
const loading = ref(true)
const loadError = ref<string | null>(null)
const busy = ref<string | null>(null)
const shown = ref<ShownLink | null>(null)
const sheetOpen = ref(false)
const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

function failure(error: unknown): string {
  return error instanceof NetworkError
    ? "Pas de connexion au serveur : l'administration demande le réseau."
    : 'Le serveur a refusé la demande. Réessaie dans un instant.'
}

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    users.value = await adminApi.users()
  } catch (error) {
    loadError.value = failure(error)
  } finally {
    loading.value = false
  }
}

function show(invitation: Invitation, path: string, title: string, help: string): void {
  shown.value = {
    title,
    help,
    url: `${location.origin}/${path}/${invitation.token}`,
    expiresAt: new Date(invitation.expiresAt).toLocaleString('fr-FR', {
      dateStyle: 'long',
      timeStyle: 'short',
    }),
  }
  sheetOpen.value = true
}

async function invite(): Promise<void> {
  busy.value = 'invite'
  try {
    const invitation = await adminApi.invite('learner')
    show(
      invitation,
      'invitation',
      "Lien d'invitation",
      "Envoie ce lien à la personne invitée. Il sert une seule fois et crée un compte d'apprenant.",
    )
  } catch (error) {
    toast(failure(error), { tone: 'bad' })
  } finally {
    busy.value = null
  }
}

async function resetLink(user: Account): Promise<void> {
  busy.value = `reset-${user.id}`
  try {
    const link = await adminApi.resetLink(user.id)
    show(
      link,
      'reinitialisation',
      `Nouveau mot de passe pour ${user.username}`,
      'Ce lien remplace le précédent. Il sert une seule fois et ferme les sessions ouvertes du compte.',
    )
  } catch (error) {
    toast(failure(error), { tone: 'bad' })
  } finally {
    busy.value = null
  }
}

async function copy(): Promise<void> {
  if (!shown.value) return
  try {
    await navigator.clipboard.writeText(shown.value.url)
    toast('Lien copié', { tone: 'ok' })
  } catch {
    toast('Copie impossible : sélectionne le lien et copie-le à la main.', { tone: 'bad' })
  }
}

async function share(): Promise<void> {
  if (!shown.value) return
  try {
    await navigator.share({ title: 'Boarding Pass', url: shown.value.url })
  } catch {
    // Partage annulé par l'utilisateur : rien à signaler
  }
}

function since(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', { dateStyle: 'medium' })
}

onMounted(load)
</script>

<template>
  <ScreenHeader title="Comptes" :back="{ name: 'settings' }" back-label="Retour aux réglages" />
  <div class="body">
    <BpButton variant="sun" :loading="busy === 'invite'" @click="invite">
      Créer un lien d'invitation
    </BpButton>

    <p v-if="loading" class="muted">Chargement des comptes…</p>
    <BpCard v-else-if="loadError" tone="sunk" class="error">
      <p>{{ loadError }}</p>
      <BpButton variant="ghost" @click="load">Réessayer</BpButton>
    </BpCard>
    <ul v-else class="users">
      <li v-for="user in users" :key="user.id" class="user">
        <div class="who">
          <strong>{{ user.username }}</strong>
          <small>
            {{ user.role === 'admin' ? 'Admin' : 'Apprenant' }}, depuis le
            {{ since(user.createdAt) }}
          </small>
        </div>
        <BpButton
          variant="ghost"
          :loading="busy === `reset-${user.id}`"
          :aria-label="`Lien de réinitialisation pour ${user.username}`"
          @click="resetLink(user)"
        >
          Réinitialiser
        </BpButton>
      </li>
    </ul>
  </div>

  <BottomSheet v-model:open="sheetOpen" :title="shown?.title ?? ''">
    <template v-if="shown">
      <p class="muted">{{ shown.help }}</p>
      <output class="link" data-testid="shown-link">{{ shown.url }}</output>
      <p class="muted small">Valable jusqu'au {{ shown.expiresAt }}.</p>
      <BpButton @click="copy">Copier le lien</BpButton>
      <BpButton v-if="canShare" variant="ghost" block @click="share">Partager</BpButton>
    </template>
  </BottomSheet>
</template>

<style scoped>
.body {
  padding: 4px var(--gutter) var(--gutter);
  display: flex;
  flex-direction: column;
  gap: var(--gap);
}

.muted {
  color: var(--muted);
}

.small {
  font-size: 14px;
}

.error {
  display: flex;
  flex-direction: column;
  gap: 10px;
  color: var(--bad);
  font-weight: 700;
}

.users {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.user {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 10px 10px 14px;
  border-radius: var(--r-m);
  background: var(--sunk);
}

.who {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.who strong {
  font-family: var(--f-display);
  font-size: 22px;
  line-height: 1.1;
}

.who small {
  color: var(--muted);
  font-size: 14px;
}

.link {
  display: block;
  padding: 12px 14px;
  border-radius: var(--r-m);
  background: var(--sunk);
  font-weight: 700;
  overflow-wrap: anywhere;
  user-select: all;
}
</style>
