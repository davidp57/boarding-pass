// Routes de l'app. Les écrans du jeu vivent dans la coquille (`AppLayout` : navigation basse,
// indicateur hors ligne) et demandent une session ; connexion, inscription et réinitialisation
// sont publiques. `main.ts` renvoie vers la route `login` quand une session se perd (401).

import { watch } from 'vue'
import { createRouter, createWebHistory, type RouteLocationNormalized } from 'vue-router'

import AppLayout from '@/layouts/AppLayout.vue'
import AuthLayout from '@/layouts/AuthLayout.vue'
import { useAuthStore } from '@/stores/auth'
import { useProfileStore } from '@/stores/profile'

declare module 'vue-router' {
  interface RouteMeta {
    /** Écran accessible sans session. */
    public?: boolean
    /** Écran réservé au rôle admin. */
    admin?: boolean
    /** Écran plein cadre (séance, activité) : la navigation basse se cache. */
    fullscreen?: boolean
    /** Titre de l'onglet du navigateur. */
    title?: string
  }
}

/** Les réglages tenaient sur une page : où mènent maintenant les liens vers ses sections. */
const FORMER_SECTIONS: Record<string, { name: string; hash?: string }> = {
  '#indicatif': { name: 'settings-me', hash: '#indicatif' },
  '#s-me': { name: 'settings-me' },
  '#s-voice': { name: 'settings-voice' },
  '#s-themes': { name: 'themes' },
  '#s-rewards': { name: 'settings-rewards' },
  '#s-app': { name: 'settings-account' },
}

export function formerSection(hash: string) {
  return FORMER_SECTIONS[hash]
}

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      component: AppLayout,
      children: [
        { path: '', name: 'home', component: () => import('@/views/HomeView.vue') },
        {
          // Parcours d'accueil d'un compte neuf ; `?etape=` porte l'étape, pour le bouton retour
          path: 'bienvenue',
          name: 'welcome',
          component: () => import('@/views/WelcomeView.vue'),
          meta: { title: 'Bienvenue', fullscreen: true },
        },
        {
          path: 'themes',
          name: 'themes',
          component: () => import('@/views/ThemesView.vue'),
          meta: { title: 'Thèmes' },
        },
        {
          path: 'themes/:themeId',
          name: 'theme',
          component: () => import('@/views/ThemeView.vue'),
          meta: { title: 'Thème' },
        },
        {
          path: 'session',
          name: 'session',
          component: () => import('@/views/SessionView.vue'),
          meta: { title: 'Séance', fullscreen: true },
        },
        {
          path: 'dictionnaire',
          name: 'dictionary',
          component: () => import('@/views/DictionaryView.vue'),
          meta: { title: 'Dictionnaire' },
        },
        {
          // Le même écran, en plein cadre le temps d'un tirage : le retour du navigateur ramène au
          // choix des mots. Sans tirage en cours, `DictionaryView` y ramène aussi.
          path: 'dictionnaire/exercice',
          name: 'dictionary-exercise',
          component: () => import('@/views/DictionaryView.vue'),
          meta: { title: 'Dictionnaire', fullscreen: true },
        },
        {
          path: 'defi',
          name: 'duo',
          component: () => import('@/views/DuoView.vue'),
          meta: { title: 'Défi à deux' },
        },
        {
          path: 'progres',
          name: 'progress',
          component: () => import('@/views/ProgressView.vue'),
          meta: { title: 'Progrès' },
        },
        {
          path: 'play/:themeId/:activity',
          name: 'play',
          component: () => import('@/views/PlayView.vue'),
          meta: { title: 'Activité', fullscreen: true },
        },
        {
          path: 'reglages',
          name: 'settings',
          component: () => import('@/views/SettingsView.vue'),
          meta: { title: 'Réglages' },
        },
        {
          path: 'reglages/toi',
          name: 'settings-me',
          component: () => import('@/views/settings/MeSettings.vue'),
          meta: { title: 'Toi' },
        },
        {
          path: 'reglages/voix',
          name: 'settings-voice',
          component: () => import('@/views/settings/VoiceSettings.vue'),
          meta: { title: 'Voix et micro' },
        },
        {
          path: 'reglages/affichage',
          name: 'settings-display',
          component: () => import('@/views/settings/DisplaySettings.vue'),
          meta: { title: 'Affichage et sons' },
        },
        {
          path: 'reglages/recompenses',
          name: 'settings-rewards',
          component: () => import('@/views/settings/RewardsSettings.vue'),
          meta: { title: 'Récompenses réelles' },
        },
        {
          path: 'reglages/compte',
          name: 'settings-account',
          component: () => import('@/views/settings/AccountSettings.vue'),
          meta: { title: "Mon compte et l'app" },
        },
        {
          path: 'admin',
          name: 'admin',
          component: () => import('@/views/AdminView.vue'),
          meta: { title: 'Comptes', admin: true },
        },
        {
          path: 'vitrine',
          name: 'showcase',
          component: () => import('@/views/ShowcaseView.vue'),
          meta: { title: 'Vitrine du design system', admin: true },
        },
        {
          path: 'ecoute',
          name: 'listen',
          component: () => import('@/views/ListenView.vue'),
          meta: { title: 'Écoute des voix', admin: true },
        },
        {
          // On y vient par « Voix et micro », dans les réglages
          path: 'diag-micro',
          name: 'diag-micro',
          component: () => import('@/views/DiagMicView.vue'),
          meta: { title: 'Diagnostic du micro' },
        },
      ],
    },
    {
      path: '/',
      component: AppLayout,
      meta: { fullscreen: true },
      children: [
        {
          path: 'challenge/:themeId',
          name: 'challenge',
          component: () => import('@/views/ChallengeView.vue'),
          meta: { title: 'Défi à deux', fullscreen: true },
        },
        {
          path: 'themes/:themeId/sheet',
          name: 'sheet',
          component: () => import('@/views/ConversationSheet.vue'),
          meta: { title: 'Fiche conversation', fullscreen: true },
        },
      ],
    },
    {
      path: '/',
      component: AuthLayout,
      meta: { public: true },
      children: [
        {
          path: 'connexion',
          name: 'login',
          component: () => import('@/views/auth/LoginView.vue'),
          meta: { title: 'Connexion' },
        },
        {
          path: 'invitation/:token',
          name: 'register',
          component: () => import('@/views/auth/RegisterView.vue'),
          meta: { title: 'Inscription' },
        },
        {
          path: 'reinitialisation/:token',
          name: 'reset',
          component: () => import('@/views/auth/ResetView.vue'),
          meta: { title: 'Nouveau mot de passe' },
        },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: { name: 'home' } },
  ],
  // Un lien vers une section (`#indicatif` des réglages) l'amène à l'écran ; sinon, haut de page
  scrollBehavior: (to) => (to.hash ? { el: to.hash, top: 16 } : { top: 0 }),
})

/** Attend que `auth.init()` ait tranché (session, dernière session connue, ou aucune). */
function authSettled(auth: ReturnType<typeof useAuthStore>): Promise<void> {
  if (auth.status !== 'unknown') return Promise.resolve()
  return new Promise((resolve) => {
    const stop = watch(
      () => auth.status,
      (status) => {
        if (status === 'unknown') return
        stop()
        resolve()
      },
    )
  })
}

/** Où aller après une connexion : la page demandée, si c'est bien une page de l'app. */
export function redirectTarget(route: RouteLocationNormalized): string {
  const redirect = route.query.redirect
  if (typeof redirect !== 'string' || !redirect.startsWith('/')) return '/'
  // Le navigateur lit `/\x` comme `//x` (autre site) : on résout l'adresse et on compare l'origine
  try {
    const url = new URL(redirect, window.location.origin)
    return url.origin === window.location.origin ? `${url.pathname}${url.search}${url.hash}` : '/'
  } catch {
    return '/'
  }
}

router.beforeEach(async (to, from) => {
  const auth = useAuthStore()
  await authSettled(auth)
  const signedIn = auth.status === 'authenticated'
  if (to.meta.public) {
    // Déjà connecté : la page de connexion n'a plus d'objet
    if (signedIn && to.name === 'login') return redirectTarget(to)
    return true
  }
  if (!signedIn)
    return { name: 'login', query: to.fullPath === '/' ? {} : { redirect: to.fullPath } }
  if (to.meta.admin && !auth.isAdmin) return { name: 'home' }
  const moved = to.name === 'settings' && formerSection(to.hash)
  if (moved) return moved
  // Compte neuf : l'accueil serait vide, le parcours passe d'abord. Un profil déjà modifié n'y
  // entre jamais ; une fois dedans, chaque étape modifie le profil sans en faire sortir.
  const { untouched } = useProfileStore()
  if (to.name === 'home' && untouched) return { name: 'welcome' }
  if (to.name === 'welcome' && !untouched && from.name !== 'welcome') return { name: 'home' }
  return true
})

/**
 * Au démarrage, l'accueil s'affiche avant que le profil arrive du serveur : quand celui-ci
 * confirme un compte neuf, l'accueil laisse la place au parcours.
 */
export function leadNewcomers(): () => void {
  const profile = useProfileStore()
  return watch(
    () => profile.untouched && router.currentRoute.value.name === 'home',
    (lost) => {
      if (lost) void router.replace({ name: 'welcome' })
    },
  )
}

router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} · Boarding Pass` : 'Boarding Pass'
})

export default router
