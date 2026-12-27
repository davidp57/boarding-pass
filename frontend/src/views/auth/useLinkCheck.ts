// Vérifie un lien à usage unique (invitation, réinitialisation) à l'ouverture de l'écran, pour ne
// pas laisser remplir un formulaire pour rien. Seule une réponse 404 du serveur condamne le lien :
// serveur injoignable, lent ou en erreur, le formulaire s'affiche et l'envoi tranchera.

import { ref, type Ref } from 'vue'

import { ApiError } from '@/services/api'

/** `checking` : réponse attendue ; `usable` : le formulaire s'affiche ; `dead` : lien inutilisable. */
export type LinkStatus = 'checking' | 'usable' | 'dead'

export function useLinkCheck(check: () => Promise<unknown>): Ref<LinkStatus> {
  const status = ref<LinkStatus>('checking')
  check().then(
    () => (status.value = 'usable'),
    (error: unknown) =>
      (status.value = error instanceof ApiError && error.status === 404 ? 'dead' : 'usable'),
  )
  return status
}
