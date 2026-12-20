import { fileURLToPath, URL } from 'node:url'
import { readFileSync } from 'node:fs'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// La version vient de pyproject.toml : une seule source
const pyproject = readFileSync(new URL('../pyproject.toml', import.meta.url), 'utf-8')
const appVersion = pyproject.match(/^version\s*=\s*"([^"]+)"/m)?.[1] ?? '0.0.0'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8000',
    },
  },
})
