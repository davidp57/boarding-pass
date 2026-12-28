<script setup lang="ts">
// Étoile d'une carte du dictionnaire : met le mot dans le carnet, ou l'en retire. Le carnet vit
// dans le journal (`notebook_added`, `notebook_removed`) : il suit l'apprenant sur ses appareils.
import { computed, ref } from 'vue'

import IconButton from '@/components/ui/IconButton.vue'
import { toast } from '@/components/ui/toasts'
import { DICTIONARY_ID, dictionaryKey } from '@/core/dictionary'
import { useGameStore } from '@/stores/game'

const props = defineProps<{ wordId: string }>()

const game = useGameStore()
const kept = computed(() => game.state?.notebook.includes(dictionaryKey(props.wordId)) ?? false)
// Un double appui n'écrit qu'un événement : l'étoile change quand le premier est enregistré
const saving = ref(false)

async function toggle(): Promise<void> {
  if (saving.value) return
  saving.value = true
  try {
    await game.record(kept.value ? 'notebook_removed' : 'notebook_added', {
      themeId: DICTIONARY_ID,
      wordId: props.wordId,
    })
  } catch (error) {
    console.warn('Carnet non enregistré', error)
    toast("Ton carnet n'a pas pu être enregistré.", { tone: 'bad' })
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <IconButton
    class="star"
    :class="{ kept }"
    :icon="kept ? 'star-full' : 'star'"
    :label="kept ? 'Retirer du carnet' : 'Mettre dans le carnet'"
    @click="toggle"
  />
</template>

<style scoped>
.star.kept {
  color: var(--tangerine-ink);
}
</style>
