<script setup lang="ts">
// Écran « Comptes » de l'admin : inviter, voir et retirer les invitations en cours, et gérer chaque
// compte (lien de mot de passe, désactivation, suppression) dans une feuille du bas.
// Un lien n'est montré qu'une fois (le serveur ne le redonne pas) : on l'affiche dans une
// feuille du bas, avec « Copier » et, sur téléphone, « Partager ».
import { computed, onMounted, ref } from 'vue'

import BottomSheet from '@/components/ui/BottomSheet.vue'
import BpButton from '@/components/ui/BpButton.vue'
import BpCard from '@/components/ui/BpCard.vue'
import IconButton from '@/components/ui/IconButton.vue'
import ScreenHeader from '@/components/ui/ScreenHeader.vue'
import TextField from '@/components/ui/TextField.vue'
import { toast } from '@/components/ui/toasts'
import {
  adminApi,
  ApiError,
  NetworkError,
  type AdminAccount,
  type Invitation,
  type PendingInvitation,
} from '@/services/api'
import { useAuthStore } from '@/stores/auth'

interface ShownLink {
  title: string
  help: string
  url: string
  expiresAt: string
}

const auth = useAuthStore()
const users = ref<AdminAccount[]>([])
const invitations = ref<PendingInvitation[]>([])
const loading = ref(true)
const loadError = ref<string | null>(null)
const busy = ref<string | null>(null)
const shown = ref<ShownLink | null>(null)
const sheetOpen = ref(false)
const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

function failure(error: unknown): string {
  if (error instanceof ApiError && error.status === 409) {
    return 'Impossible : il doit rester au moins un admin actif.'
  }
  if (error instanceof ApiError && error.status === 404) {
    return "Ce compte ou cette invitation n'existe plus."
  }
  return error instanceof NetworkError
    ? "Pas de connexion au serveur : l'administration demande le réseau."
    : 'Le serveur a refusé la demande. Réessaie dans un instant.'
}

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    const lists = await Promise.all([adminApi.users(), adminApi.invitations()])
    users.value = lists[0]
    invitations.value = lists[1]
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
  await refresh()
}

/** Relit les listes sans vider l'écran ; en cas d'échec, l'action, elle, a déjà répondu. */
async function refresh(): Promise<void> {
  try {
    const lists = await Promise.all([adminApi.users(), adminApi.invitations()])
    users.value = lists[0]
    invitations.value = lists[1]
  } catch {
    // Les listes affichées restent ; « Comptes » les relira à la prochaine ouverture
  }
}

/** Lance une action, dit ce qui s'est passé, puis relit les listes. Rend vrai si elle a abouti. */
async function run(key: string, action: () => Promise<unknown>, done: string): Promise<boolean> {
  busy.value = key
  let ok = false
  try {
    await action()
    ok = true
    toast(done, { tone: 'ok' })
  } catch (error) {
    toast(failure(error), { tone: 'bad' })
  }
  await refresh()
  busy.value = null
  return ok
}

function removeInvitation(invitation: PendingInvitation): Promise<boolean> {
  return run(
    `invitation-${invitation.id}`,
    () => adminApi.removeInvitation(invitation.id),
    'Invitation retirée : son lien ne sert plus.',
  )
}

// Feuille d'un compte
const managedId = ref<number | null>(null)
const managed = computed(() => users.value.find((u) => u.id === managedId.value))
const manageOpen = ref(false)
const deleting = ref(false)
const typedName = ref('')
const isMe = computed(() => managed.value?.id === auth.account?.id)
const nameMatches = computed(
  () => typedName.value.trim().toLowerCase() === managed.value?.username.toLowerCase(),
)

function manage(user: AdminAccount): void {
  managedId.value = user.id
  deleting.value = false
  typedName.value = ''
  manageOpen.value = true
}

async function toggleDisabled(user: AdminAccount): Promise<void> {
  const ok = user.disabledAt
    ? await run('disable', () => adminApi.enable(user.id), `${user.username} peut se reconnecter.`)
    : await run(
        'disable',
        () => adminApi.disable(user.id),
        `${user.username} est désactivé. Sa progression est gardée.`,
      )
  if (ok) manageOpen.value = false
}

async function remove(user: AdminAccount): Promise<void> {
  if (!nameMatches.value) return
  const done = `Le compte ${user.username} est supprimé.`
  if (await run('delete', () => adminApi.remove(user.id), done)) manageOpen.value = false
}

async function resetLink(user: AdminAccount): Promise<void> {
  busy.value = 'reset'
  try {
    const link = await adminApi.resetLink(user.id)
    manageOpen.value = false
    show(
      link,
      'reinitialisation',
      `Nouveau mot de passe pour ${user.username}`,
      'Ce lien remplace le précédent et sert une seule fois. Il change le mot de passe et ferme les sessions ouvertes du compte. La progression ne bouge pas.',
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

/** Avec l'heure : deux invitations du même jour doivent se distinguer. */
function sinceTime(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })
}

function details(user: AdminAccount): string {
  const role = user.role === 'admin' ? 'Admin' : 'Apprenant'
  const seen = user.lastActivityAt ? `le ${since(user.lastActivityAt)}` : 'jamais'
  return `${role}, depuis le ${since(user.createdAt)}. Dernière activité : ${seen}.`
}

onMounted(load)
</script>

<template>
  <ScreenHeader
    title="Comptes"
    :back="{ name: 'settings-account' }"
    back-label="Retour aux réglages"
  />
  <div class="body">
    <BpButton variant="sun" :loading="busy === 'invite'" @click="invite">
      Créer un lien d'invitation
    </BpButton>

    <p v-if="loading" class="muted">Chargement des comptes…</p>
    <BpCard v-else-if="loadError" tone="sunk" class="error">
      <p>{{ loadError }}</p>
      <BpButton variant="ghost" @click="load">Réessayer</BpButton>
    </BpCard>
    <template v-else>
      <section v-if="invitations.length" aria-labelledby="h-invitations">
        <h2 id="h-invitations">Invitations en cours</h2>
        <ul class="list">
          <li v-for="invitation in invitations" :key="invitation.id" class="item">
            <div class="who">
              <strong>{{ invitation.role === 'admin' ? 'Admin' : 'Apprenant' }}</strong>
              <small>
                Créée le {{ sinceTime(invitation.createdAt) }}, valable jusqu'au
                {{ since(invitation.expiresAt) }}.
              </small>
            </div>
            <IconButton
              icon="close"
              :label="`Retirer l'invitation du ${sinceTime(invitation.createdAt)}`"
              :disabled="busy !== null"
              @click="removeInvitation(invitation)"
            />
          </li>
        </ul>
      </section>

      <section aria-labelledby="h-users">
        <h2 id="h-users">Comptes</h2>
        <ul class="list">
          <li v-for="user in users" :key="user.id" class="item">
            <div class="who">
              <strong>{{ user.username }}</strong>
              <small v-if="user.disabledAt" class="off">
                Désactivé le {{ since(user.disabledAt) }}
              </small>
              <small>{{ details(user) }}</small>
            </div>
            <BpButton variant="ghost" :aria-label="`Gérer ${user.username}`" @click="manage(user)">
              Gérer
            </BpButton>
          </li>
        </ul>
      </section>
    </template>
  </div>

  <BottomSheet v-model:open="manageOpen" :title="managed?.username ?? ''">
    <template v-if="managed && !deleting">
      <p class="muted">{{ details(managed) }}</p>
      <BpButton
        v-if="!managed.disabledAt"
        variant="ghost"
        block
        :loading="busy === 'reset'"
        @click="resetLink(managed)"
      >
        Lien de mot de passe
      </BpButton>
      <p v-if="isMe" class="muted small">
        C'est ton compte : pour le supprimer, va dans « Mon compte et l'app », dans les réglages.
      </p>
      <template v-else>
        <BpButton
          variant="ghost"
          block
          :loading="busy === 'disable'"
          @click="toggleDisabled(managed)"
        >
          {{ managed.disabledAt ? 'Réactiver le compte' : 'Désactiver le compte' }}
        </BpButton>
        <p class="muted small">
          {{
            managed.disabledAt
              ? 'La connexion marchera de nouveau, avec la même progression.'
              : 'Désactivé, un compte est déconnecté partout et ne peut plus se connecter. Sa progression est gardée.'
          }}
        </p>
        <BpButton variant="ghost" block class="danger" @click="deleting = true">
          Supprimer le compte
        </BpButton>
      </template>
    </template>
    <form v-else-if="managed" class="form" @submit.prevent="remove(managed)">
      <p>
        Le compte et toute sa progression seront effacés.
        <strong>Ce n'est pas réversible depuis l'app.</strong>
      </p>
      <TextField v-model="typedName" :label="`Écris « ${managed.username} » pour confirmer`" />
      <BpButton
        type="submit"
        variant="ghost"
        block
        class="danger"
        :loading="busy === 'delete'"
        :disabled="!nameMatches"
      >
        Supprimer pour toujours
      </BpButton>
      <BpButton variant="ghost" block @click="deleting = false">Annuler</BpButton>
    </form>
  </BottomSheet>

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
  font-size: var(--text-14);
}

.error {
  display: flex;
  flex-direction: column;
  gap: 10px;
  color: var(--bad);
  font-weight: 700;
}

section,
.form {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

h2 {
  font-size: var(--text-24);
}

.danger {
  border-color: var(--bad);
  color: var(--bad);
}

.list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.item {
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
  font-size: var(--text-22);
  line-height: 1.1;
}

.who small {
  color: var(--muted);
  font-size: var(--text-14);
}

.who .off {
  color: var(--bad);
  font-weight: 700;
}

.item :deep(.icon-btn) {
  background: transparent;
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
