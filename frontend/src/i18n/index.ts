import { createI18n } from 'vue-i18n'

import fr from './fr'

// Interface en français seulement pour le MVP ; vue-i18n reste en place pour la suite
export const i18n = createI18n({
  legacy: false,
  locale: 'fr',
  fallbackLocale: 'fr',
  messages: { fr },
})
