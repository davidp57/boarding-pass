<script setup lang="ts">
// Zone des résultats, lue par les lecteurs d'écran et invisible à l'œil (voir `announcer.ts`).
import { announcement } from './announcer'
import { toastLayer } from './toasts'
</script>

<template>
  <!-- Une feuille modale rend le reste de la page muet : la zone y entre, comme les toasts -->
  <Teleport :to="toastLayer()">
    <p class="sr-only" role="status" aria-live="polite" aria-atomic="true" data-announcer>
      <template v-for="(part, n) in announcement" :key="n"
        ><template v-if="typeof part === 'string'">{{ part }}</template
        ><span v-else lang="en">{{ part.en }}</span
        >{{ ' ' }}</template
      >
    </p>
  </Teleport>
</template>
