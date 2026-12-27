import { fileURLToPath } from 'node:url'
import { mergeConfig, defineConfig, configDefaults } from 'vitest/config'
import viteConfig from './vite.config'

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      globals: true,
      exclude: [...configDefaults.exclude, 'e2e/**'],
      root: fileURLToPath(new URL('./', import.meta.url)),
      coverage: {
        // Tout le code de l'app, même celui qu'aucun test n'importe
        include: ['src/**/*.{ts,vue}'],
        exclude: ['src/types/generated/**', 'src/**/__tests__/**'],
        // Mesuré le 2026-12-27 ; chaque seuil est l'entier juste en dessous. Les branches varient de
        // 82,00 à 82,05 % d'un lancement à l'autre : 82 ferait échouer la CI au hasard.
        thresholds: { statements: 88, branches: 81, functions: 87, lines: 90 },
      },
    },
  }),
)
