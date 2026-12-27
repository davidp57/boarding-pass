// Client HTTP de l'API (voir docs/api.md).
// Toutes les requêtes portent le cookie de session `bp_session` ; une erreur sort toujours typée :
// `ApiError` quand le serveur a répondu, `NetworkError` quand il n'a pas pu être joint.

/** Le serveur a répondu avec un statut d'erreur. */
export class ApiError extends Error {
  readonly status: number
  /** Champ `detail` de FastAPI : un texte, ou la liste des erreurs de validation (422). */
  readonly detail: unknown
  /** Secondes à attendre, lues dans `Retry-After` (429). */
  readonly retryAfter: number | null

  constructor(status: number, detail: unknown, retryAfter: number | null = null) {
    super(typeof detail === 'string' ? detail : `HTTP ${status}`)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
    this.retryAfter = retryAfter
  }

  get unauthorized(): boolean {
    return this.status === 401
  }
}

/** Pas de réponse : hors ligne, serveur injoignable ou requête interrompue. */
export class NetworkError extends Error {
  /** Erreur d'origine levée par `fetch`. */
  readonly cause: unknown

  constructor(cause: unknown) {
    super('Serveur injoignable')
    this.name = 'NetworkError'
    this.cause = cause
  }
}

/** Vrai pour une erreur qui peut passer en réessayant plus tard : réseau, 5xx, 429, 408. */
export function isTransient(error: unknown): boolean {
  if (error instanceof NetworkError) return true
  if (error instanceof ApiError) {
    return error.status >= 500 || error.status === 429 || error.status === 408
  }
  return false
}

type UnauthorizedHandler = () => void

let onUnauthorized: UnauthorizedHandler | null = null

/**
 * Appelé quand une route protégée répond 401 : la session est perdue (expirée, révoquée,
 * mot de passe réinitialisé). L'application y renvoie vers l'écran de connexion.
 */
export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  onUnauthorized = handler
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  /** Envoyé en JSON ; un `Blob` part tel quel, avec son type (enregistrement audio). */
  body?: unknown
  /**
   * Ne pas appeler le gestionnaire de 401. Pour les routes où 401 est une réponse attendue :
   * mauvais mot de passe, « qui suis-je ? » sans session.
   */
  allowUnauthorized?: boolean
  /**
   * La requête redemande le mot de passe : un 401 qui dit `WRONG_PASSWORD` est une réponse
   * attendue ; tout autre 401 reste une session perdue.
   */
  confirmsPassword?: boolean
  /**
   * La requête ferme les sessions du compte, et sa réponse porte le nouveau cookie. Elle passe
   * seule : celles en cours finissent d'abord, les suivantes l'attendent. Sinon, une synchro
   * partie avec l'ancien cookie reviendrait en 401 et déconnecterait cet appareil.
   */
  renewsSession?: boolean
  /**
   * Délai au-delà duquel la requête est abandonnée (`NetworkError`). Sans délai, un réseau qui
   * ne répond pas laisse `fetch` attendre le délai du système, souvent plus d'une minute.
   */
  timeoutMs?: number
}

/** `detail` d'un 401 pour un mauvais mot de passe, sur une route qui a déjà une session. */
export const WRONG_PASSWORD = 'mot de passe incorrect'

/** Attente maximale des requêtes en cours avant un changement de session. */
const DRAIN_TIMEOUT_MS = 5000

const API_BASE = '/api'

function parseRetryAfter(value: string | null): number | null {
  if (value === null) return null
  const seconds = Number(value)
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null
}

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

const inFlight = new Set<Promise<unknown>>()
/** Changement de session en cours : ne rejette jamais. */
let renewal: Promise<void> | null = null
let renewals = 0

async function drained(): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, DRAIN_TIMEOUT_MS)
  })
  await Promise.race([Promise.allSettled(inFlight), late])
  clearTimeout(timer)
}

async function renewSession<T>(path: string, options: RequestOptions): Promise<T> {
  while (renewal) await renewal
  let finish = () => {}
  renewal = new Promise((resolve) => (finish = resolve))
  try {
    await drained()
    return await send<T>(path, options)
  } finally {
    renewals += 1
    renewal = null
    finish()
  }
}

/** Appelle `path` (relatif à `/api`) et renvoie le JSON de la réponse, ou `null` sans corps. */
export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const attempt = async (): Promise<T> => {
    if (options.renewsSession) return renewSession<T>(path, options)
    while (renewal) await renewal
    const sending = send<T>(path, options)
    inFlight.add(sending)
    try {
      return await sending
    } finally {
      inFlight.delete(sending)
    }
  }

  const before = renewals
  try {
    return await attempt()
  } catch (error) {
    if (!(error instanceof ApiError) || !error.unauthorized || options.allowUnauthorized) {
      throw error
    }
    if (options.confirmsPassword && error.detail === WRONG_PASSWORD) throw error
    // Partie avec l'ancien cookie, trop lente pour avoir été attendue : elle repart une fois
    if (!options.renewsSession && (renewal || renewals !== before)) {
      try {
        return await attempt()
      } catch (again) {
        if (again instanceof ApiError && again.unauthorized) onUnauthorized?.()
        throw again
      }
    }
    onUnauthorized?.()
    throw error
  }
}

async function send<T>(path: string, options: RequestOptions): Promise<T> {
  const init: RequestInit = {
    method: options.method ?? 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json' },
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  if (options.timeoutMs !== undefined) {
    const controller = new AbortController()
    timer = setTimeout(() => controller.abort(), options.timeoutMs)
    init.signal = controller.signal
  }
  if (options.body instanceof Blob) {
    init.headers = {
      ...init.headers,
      'Content-Type': options.body.type || 'application/octet-stream',
    }
    init.body = options.body
  } else if (options.body !== undefined) {
    init.headers = { ...init.headers, 'Content-Type': 'application/json' }
    init.body = JSON.stringify(options.body)
  }

  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, init)
  } catch (error) {
    throw new NetworkError(error)
  } finally {
    clearTimeout(timer)
  }

  let body: unknown
  try {
    body = await readBody(response)
  } catch (error) {
    // Connexion coupée pendant la lecture du corps
    throw new NetworkError(error)
  }

  if (!response.ok) {
    const detail =
      body !== null && typeof body === 'object' && 'detail' in body ? body.detail : body
    throw new ApiError(
      response.status,
      detail,
      parseRetryAfter(response.headers.get('Retry-After')),
    )
  }
  return body as T
}
