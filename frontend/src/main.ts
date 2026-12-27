import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router, { leadNewcomers } from './router'
import { i18n } from './i18n'
import { setUnauthorizedHandler } from './services/api'
import { installErrorReporting } from './services/clientErrors'
import { listenForInstallPrompt } from './services/pwa/install'
import { registerServiceWorker } from './services/pwa/register'
import { loadAudioIndex } from './services/voice/audio'
import { setAudioFiles } from './services/voice/state'
import { useAuthStore } from './stores/auth'
import './design'

// Avant tout : le navigateur émet l'invite d'installation tôt, une seule fois
listenForInstallPrompt()

const pinia = createPinia()
const app = createApp(App)
// Avant les greffons : une erreur de leur installation part aussi
installErrorReporting(app, router)
app.use(pinia).use(router).use(i18n).mount('#app')

const auth = useAuthStore(pinia)

// Session perdue (expirée, révoquée, mot de passe réinitialisé) : retour à la connexion
setUnauthorizedHandler(() => {
  void auth.handleUnauthorized()
  if (router.hasRoute('login') && router.currentRoute.value.name !== 'login') {
    void router.push({ name: 'login', query: { redirect: router.currentRoute.value.fullPath } })
  }
})

// Suppression du compte restée sans réponse : au retour du réseau, on saura
window.addEventListener('online', () => {
  void auth.settleDeletions().then((closed) => {
    if (closed) void router.replace({ name: 'login' })
  })
})

leadNewcomers()
void auth.init()
// Index des fichiers audio : un morceau à part du bundle, chargé sans retarder l'affichage
void loadAudioIndex().then(setAudioFiles)
registerServiceWorker()
