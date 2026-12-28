// Toasts : messages courts en bas de l'écran, au-dessus de la navigation.
// `toast('Profil enregistré')` depuis n'importe où ; `<ToastHost />` (dans App.vue) les affiche.

import { computed, shallowRef } from 'vue'

export type ToastTone = 'info' | 'ok' | 'bad' | 'xp'

export interface Toast {
  id: number
  text: string
  tone: ToastTone
}

export interface ToastOptions {
  tone?: ToastTone
  /** Durée d'affichage en millisecondes. */
  duration?: number
}

/** Au-delà, le plus ancien part : l'écran ne se couvre pas de messages. */
const MAX_TOASTS = 3
const DEFAULT_DURATION = 3500

export const toasts = shallowRef<readonly Toast[]>([])

// Une feuille modale (<dialog>.showModal) passe au-dessus de toute la page et rend le reste inerte :
// un toast resté dans <body> y serait caché et muet. Chaque feuille ouverte s'inscrit ici, et
// <ToastHost> se déplace dans la dernière ouverte.
const layers = shallowRef<readonly HTMLElement[]>([])

/** Conteneur où afficher les toasts : la dernière feuille modale ouverte, sinon `body`. */
export function toastLayer(): HTMLElement | 'body' {
  return layers.value[layers.value.length - 1] ?? 'body'
}

/** Une feuille modale est ouverte : une autre attend son tour. */
export const sheetOpen = computed(() => layers.value.length > 0)

export function addToastLayer(el: HTMLElement): void {
  layers.value = [...layers.value.filter((l) => l !== el), el]
}

export function removeToastLayer(el: HTMLElement): void {
  layers.value = layers.value.filter((l) => l !== el)
}

let nextId = 1
const timers = new Map<number, ReturnType<typeof setTimeout>>()

export function dismissToast(id: number): void {
  clearTimeout(timers.get(id))
  timers.delete(id)
  toasts.value = toasts.value.filter((t) => t.id !== id)
}

export function toast(text: string, options: ToastOptions = {}): number {
  const id = nextId++
  const next = [...toasts.value, { id, text, tone: options.tone ?? 'info' }]
  for (const old of next.slice(0, Math.max(0, next.length - MAX_TOASTS))) dismissToast(old.id)
  toasts.value = next.slice(-MAX_TOASTS)
  timers.set(
    id,
    setTimeout(() => dismissToast(id), options.duration ?? DEFAULT_DURATION),
  )
  return id
}
