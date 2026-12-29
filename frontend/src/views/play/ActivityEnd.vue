<script setup lang="ts">
// Fin d'une activité lancée seule (`/play`, dictionnaire) : bilan, XP gagnée, tampon daté,
// « Rejouer », et l'autre sortie de l'écran dans le slot.
import { computed } from 'vue'

import BpButton from '@/components/ui/BpButton.vue'
import FlapText from '@/components/ui/FlapText.vue'
import PassportPage from '@/components/ui/PassportPage.vue'
import PassportStamp from '@/components/ui/PassportStamp.vue'

const props = defineProps<{
  summary: string
  /** XP gagnée ; `null` quand elle ne se calcule pas. */
  gained: number | null
  /** Titre du tampon. */
  stamp: string
  /** Lieu écrit sous le titre du tampon, au-dessus de la date. */
  place: string
  /** L'activité reste à faire, et pourquoi : ni félicitations, ni tampon. */
  unfinished?: string
}>()

defineEmits<{ replay: [] }>()

const stampLines = computed(() => {
  const date = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
  return [props.place, date].filter(Boolean)
})
</script>

<template>
  <section class="end" aria-labelledby="end-title">
    <div class="end-head">
      <h1 id="end-title">{{ unfinished ? 'À retenter' : 'Bien joué !' }}</h1>
      <p>{{ summary }}</p>
      <p v-if="unfinished" class="note">{{ unfinished }}</p>
      <p v-else-if="gained !== null" class="gain">
        <FlapText :text="`+${gained} XP`" animate />
      </p>
      <p v-if="gained === 0 && !unfinished" class="note">
        L'XP de cette activité est déjà gagnée pour aujourd'hui.
      </p>
    </div>
    <div class="end-actions">
      <PassportPage v-if="!unfinished" shake>
        <PassportStamp :title="stamp" :lines="stampLines" slam />
      </PassportPage>
      <div class="spacer" />
      <div class="thumb-foot">
        <BpButton @click="$emit('replay')">Rejouer</BpButton>
        <slot />
      </div>
    </div>
  </section>
</template>

<style scoped>
.end {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.end-head {
  background: var(--visa-head);
  color: #fff;
  padding: 26px var(--gutter) 30px;
  text-align: center;
}

.end-head h1 {
  font-size: var(--text-44);
}

.end-head p {
  font-weight: 600;
  opacity: 0.92;
}

.gain {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-76);
  line-height: 1;
  color: var(--sun);
  margin-top: 10px;
}

.end-head .gain {
  opacity: 1;
}

.note {
  margin-top: 8px;
  font-size: var(--text-15);
}

.end-actions {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 24px var(--gutter) 20px;
}

.spacer {
  flex: 1;
}
</style>
