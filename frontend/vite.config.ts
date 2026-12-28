import { fileURLToPath, URL } from 'node:url'
import { readFileSync } from 'node:fs'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'

import { splitContent } from './vite/content'

// La version vient de pyproject.toml : une seule source
const pyproject = readFileSync(new URL('../pyproject.toml', import.meta.url), 'utf-8')
const appVersion = pyproject.match(/^version\s*=\s*"([^"]+)"/m)?.[1] ?? '0.0.0'
// Commit de l'image, passé par l'argument Docker `GIT_SHA` ; `dev` en local
const gitSha = (process.env.GIT_SHA || 'dev').slice(0, 7)

// Contenu JSON, à la racine du dépôt : `splitContent` en fait un morceau par thème
const contentDir = fileURLToPath(new URL('../content', import.meta.url))

// Fichiers audio de tout le contenu, toutes voix et tous indicatifs confondus. Le cache audio du
// téléphone les tient tous, avec de la marge pour ceux d'un ancien texte : un thème téléchargé pour
// le hors-ligne n'en chasse donc jamais un autre.
const audioFiles = ['audio-index.json', 'audio-index-vocabulary.json'].flatMap((name) => {
  const { voices } = JSON.parse(
    readFileSync(new URL(`../content/${name}`, import.meta.url), 'utf-8'),
  ) as { voices: Record<string, Record<string, string>> }
  return Object.values(voices).flatMap((files) => Object.values(files))
})
const audioCacheEntries = new Set(audioFiles).size + 2000

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    splitContent(contentDir),
    VitePWA({
      // Mise à jour sans couper l'apprenant : voir src/services/pwa/register.ts
      registerType: 'prompt',
      injectRegister: false,
      // Les icônes sont déjà dans globPatterns : pas de doublon dans le précache
      includeManifestIcons: false,
      manifest: {
        name: 'Boarding Pass',
        short_name: 'Boarding Pass',
        description: "L'anglais oral pour les francophones",
        lang: 'fr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        // Mandarine de la maquette : écran de lancement et barre du système
        background_color: '#ff6a3d',
        theme_color: '#ff6a3d',
        // Générées par scripts/icons.mjs
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // L'app et tous ses morceaux, donc chaque thème : une app mise à jour s'ouvre en entier sans
        // réseau, même un thème jamais ouvert
        // Le manifest est ajouté à part par le plugin
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        // Toute navigation hors ligne sert l'app ; jamais les routes de l'API
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/api\//],
        // Les fichiers audio ne sont pas précachés : chacun entre dans le cache à sa première
        // lecture (CacheFirst, leur nom change avec leur contenu). Les lectures partielles
        // (`Range`) de Safari sont servies depuis le fichier entier en cache.
        // « Disponible hors ligne » (`services/voice/offline.ts`) y range d'avance ceux d'un thème.
        // Le type est vérifié : pour un fichier absent, le serveur répond 200 avec `index.html`.
        // `/api/` passe toujours par le réseau.
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/audio/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'audio',
              rangeRequests: true,
              cacheableResponse: {
                statuses: [200],
                headers: { 'Content-Type': 'audio/mpeg' },
              },
              expiration: { maxEntries: audioCacheEntries },
            },
          },
        ],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __GIT_SHA__: JSON.stringify(gitSha),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@content': contentDir,
    },
  },
  server: {
    // En dev, Vite sert le front et ../content, rien d'autre du dépôt
    fs: {
      allow: [fileURLToPath(new URL('./', import.meta.url)), contentDir],
    },
    proxy: {
      // `Host` garde localhost:5173, l'origine de la page : sinon le serveur refuse les envois
      '/api': { target: 'http://127.0.0.1:8000', changeOrigin: false },
    },
  },
})
