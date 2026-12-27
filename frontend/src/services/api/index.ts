// Routes de l'API, une fonction par route (voir docs/api.md).

import type { GameEvent } from '@/core/events'

import { request } from './client'
import type {
  Account,
  AsrResult,
  ClientErrorReport,
  EventsPage,
  Invitation,
  PostEventsResponse,
  Profile,
} from './types'

export { ApiError, NetworkError, isTransient, setUnauthorizedHandler } from './client'
export type * from './types'

/** Taille maximale d'un lot accepté par `POST /events`. */
export const MAX_EVENTS_PER_BATCH = 500

/** Attente maximale de `/auth/me` au démarrage. */
export const ME_TIMEOUT_MS = 8000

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
}

export const adminApi = {
  users: () => request<Account[]>('/admin/users'),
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
