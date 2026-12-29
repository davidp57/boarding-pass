<script setup lang="ts">
// « Je donne ma langue au chat » : l'apprenant n'a pas la réponse et la demande. Ce que ça coûte
// dépend de l'activité (voir docs/architecture.md, « Donner sa langue au chat »).
import BpButton from '@/components/ui/BpButton.vue'

defineEmits<{ click: [] }>()
</script>

<template>
  <BpButton variant="link" class="give-up" @click="$emit('click')">
    Je donne ma langue au chat
  </BpButton>
</template>

<style scoped>
.give-up {
  align-self: center;
}
</style>
