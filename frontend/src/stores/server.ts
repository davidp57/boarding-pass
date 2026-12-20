import { ref } from 'vue'
import { defineStore } from 'pinia'

export type ServerState = 'pending' | 'ok' | 'ko'

export const useServerStore = defineStore('server', () => {
  const state = ref<ServerState>('pending')

  async function checkHealth(): Promise<void> {
    try {
      const response = await fetch('/api/health')
      state.value = response.ok ? 'ok' : 'ko'
    } catch {
      state.value = 'ko'
    }
  }

  return { state, checkHealth }
})
