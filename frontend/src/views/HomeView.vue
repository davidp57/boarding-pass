<script setup lang="ts">
import { onMounted } from 'vue'
import { useI18n } from 'vue-i18n'

import { useServerStore } from '@/stores/server'

const { t } = useI18n()
const server = useServerStore()
const version = __APP_VERSION__

onMounted(() => server.checkHealth())
</script>

<template>
  <main class="home">
    <h1>✈️ {{ t('home.title') }}</h1>
    <p>{{ t('home.tagline') }}</p>
    <p data-testid="status">
      {{
        t('home.status', {
          state: t(
            server.state === 'ok'
              ? 'home.statusOk'
              : server.state === 'ko'
                ? 'home.statusKo'
                : 'home.statusPending',
          ),
        })
      }}
    </p>
    <small>{{ t('home.version', { version }) }}</small>
  </main>
</template>

<style scoped>
.home {
  max-width: 28rem;
  margin: 0 auto;
  padding: 3rem 1.5rem;
  text-align: center;
}
</style>
