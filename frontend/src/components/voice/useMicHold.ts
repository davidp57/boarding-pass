// Retenue du micro à l'échelle d'une page (voir docs/architecture.md, « Reconnaissance sur le
// serveur ») : tant que `active` est vrai, le flux gardé du micro survit aux micros qui se
// démontent entre deux étapes (réplique de l'autre personnage, activité suivante d'une séance,
// manche suivante). Il s'ouvre toujours au premier appui, jamais ici. Il se ferme quand `active`
// redevient faux (bilan), quand la page se démonte, ou quand l'app passe en arrière-plan.
// Sans effet en mode navigateur : le flux n'y est jamais gardé.
import { onBeforeUnmount, watch } from 'vue'

import { retainMic } from '@/services/voice/recorder'

export function useMicHold(active: () => boolean = () => true): void {
  let release: (() => void) | null = null

  function letGo(): void {
    release?.()
    release = null
  }

  watch(
    active,
    (value) => {
      if (value && !release) release = retainMic()
      else if (!value) letGo()
    },
    { immediate: true },
  )

  onBeforeUnmount(letGo)
}
