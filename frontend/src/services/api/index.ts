// Routes de l'API, une fonction par route (voir docs/api.md).

import type { GameEvent } from '@/core/events'

import { request } from './client'
import type {
  Account,
  AdminAccount,
  AsrResult,
  ClientErrorReport,
  EventsPage,
  Invitation,
  PendingInvitation,
  PostEventsResponse,
  Profile,
} from './types'

export {
  ApiError,
  NetworkError,
  WRONG_PASSWORD,
  isTransient,
  setUnauthorizedHandler,
} from './client'
export type * from './types'

/** Taille maximale d'un lot accepté par `POST /events`. */
export const MAX_EVENTS_PER_BATCH = 500

/** Attente maximale de `/auth/me` au démarrage. */
export const ME_TIMEOUT_MS = 8000

/**
 * Attente maximale d'un changement de session : toutes les autres requêtes l'attendent. Bien sous
 * la minute au bout de laquelle une suppression sans réponse passe pour refusée.
 */
export const SESSION_CHANGE_TIMEOUT_MS = 20_000

/** Attente maximale de `GET /auth/accounts/…`, demandé avant le premier écran. */
export const ACCOUNT_STATUS_TIMEOUT_MS = 5000

/** Attente maximale de la vérification d'un lien : passé ce délai, le formulaire s'affiche. */
export const LINK_CHECK_TIMEOUT_MS = 5000

export const authApi = {
  login: (username: string, password: string) =>
    request<Account>('/auth/login', {
      method: 'POST',
      body: { username, password },
      allowUnauthorized: true,
    }),
  logout: () => request<null>('/auth/logout', { method: 'POST', allowUnauthorized: true }),
  /**
   * Compte de la session ; `ApiError` 401 sans session valide. Appelé au démarrage, avant le
   * premier écran : passé `ME_TIMEOUT_MS`, l'app s'ouvre sur la dernière session connue.
   */
  me: () => request<Account>('/auth/me', { allowUnauthorized: true, timeoutMs: ME_TIMEOUT_MS }),
  /** Rejette avec une `ApiError` 404 quand l'invitation ne peut plus servir. */
  checkInvitation: (token: string) =>
    request<null>(`/auth/invitations/${encodeURIComponent(token)}`, {
      allowUnauthorized: true,
      timeoutMs: LINK_CHECK_TIMEOUT_MS,
    }),
  /** Même chose pour un lien de réinitialisation du mot de passe. */
  checkResetLink: (token: string) =>
    request<null>(`/auth/reset-links/${encodeURIComponent(token)}`, {
      allowUnauthorized: true,
      timeoutMs: LINK_CHECK_TIMEOUT_MS,
    }),
  register: (token: string, username: string, password: string) =>
    request<Account>('/auth/register', {
      method: 'POST',
      body: { token, username, password },
      allowUnauthorized: true,
    }),
  reset: (token: string, password: string) =>
    request<Account>('/auth/reset', {
      method: 'POST',
      body: { token, password },
      allowUnauthorized: true,
    }),
  /** Déconnecte les autres appareils ; celui-ci garde sa session. */
  changePassword: (currentPassword: string, newPassword: string) =>
    request<Account>('/auth/password', {
      method: 'POST',
      body: { currentPassword, newPassword },
      confirmsPassword: true,
      renewsSession: true,
      timeoutMs: SESSION_CHANGE_TIMEOUT_MS,
    }),
  logoutOthers: () =>
    request<Account>('/auth/logout-others', {
      method: 'POST',
      renewsSession: true,
      timeoutMs: SESSION_CHANGE_TIMEOUT_MS,
    }),
  deleteAccount: (password: string) =>
    request<null>('/auth/me', {
      method: 'DELETE',
      body: { password },
      confirmsPassword: true,
      renewsSession: true,
      timeoutMs: SESSION_CHANGE_TIMEOUT_MS,
    }),
  /** Dit, sans session, si ce compte existe encore. */
  accountExists: async (publicId: string) => {
    const path = `/auth/accounts/${encodeURIComponent(publicId)}`
    const status = await request<{ exists?: unknown } | null>(path, {
      allowUnauthorized: true,
      timeoutMs: ACCOUNT_STATUS_TIMEOUT_MS,
    })
    // Seul un « non » explicite compte : une autre réponse ne doit rien faire effacer
    return status?.exists !== false
  },
}

export const adminApi = {
  users: () => request<AdminAccount[]>('/admin/users'),
  disable: (userId: number) => request<null>(`/admin/users/${userId}/disable`, { method: 'POST' }),
  enable: (userId: number) => request<null>(`/admin/users/${userId}/enable`, { method: 'POST' }),
  remove: (userId: number) => request<null>(`/admin/users/${userId}`, { method: 'DELETE' }),
  invitations: () => request<PendingInvitation[]>('/admin/invitations'),
  removeInvitation: (invitationId: number) =>
    request<null>(`/admin/invitations/${invitationId}`, { method: 'DELETE' }),
  invite: (role: Account['role'] = 'learner') =>
    request<Invitation>('/admin/invitations', { method: 'POST', body: { role } }),
  resetLink: (userId: number) =>
    request<Invitation>(`/admin/users/${userId}/reset-link`, { method: 'POST' }),
}

export const profileApi = {
  get: () => request<Profile>('/profile'),
  /** Le serveur renvoie le profil qui fait foi : le nôtre, ou un plus récent. */
  put: (profile: Profile) => request<Profile>('/profile', { method: 'PUT', body: profile }),
}

export const eventsApi = {
  post: (events: readonly GameEvent[]) =>
    request<PostEventsResponse>('/events', { method: 'POST', body: { events } }),
  list: (after: number, limit = MAX_EVENTS_PER_BATCH) =>
    request<EventsPage>(`/events?after=${after}&limit=${limit}`),
}

/** Attente maximale d'une transcription : envoi, file d'attente du serveur et réponse. */
export const ASR_TIMEOUT_MS = 15_000

export const asrApi = {
  /** Transcrit un enregistrement (WebM, MP4…) ; `alternatives` est vide sans parole reconnue. */
  recognize: (recording: Blob) =>
    request<AsrResult>('/asr', { method: 'POST', body: recording, timeoutMs: ASR_TIMEOUT_MS }),
}

export const clientErrorsApi = {
  /** Sans session, le 401 est attendu : une erreur ne doit pas renvoyer vers la connexion. */
  report: (report: ClientErrorReport) =>
    request<null>('/client-errors', { method: 'POST', body: report, allowUnauthorized: true }),
}
