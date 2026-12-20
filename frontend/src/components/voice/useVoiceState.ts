// État des services voix (micro refusé, échecs, API absente…) exposé à Vue.
// Chaque composant qui l'utilise relève ce que sait le navigateur, s'abonne, et se désabonne
// au démontage.

import { onScopeDispose, shallowRef, type ShallowRef } from 'vue'

import { detectVoiceSupport } from '@/services/voice/asr'
import { getVoiceState, subscribeVoiceState, type VoiceState } from '@/services/voice/state'

export function useVoiceState(): Readonly<ShallowRef<Readonly<VoiceState>>> {
  detectVoiceSupport()
  const state = shallowRef(getVoiceState())
  const unsubscribe = subscribeVoiceState((next) => (state.value = next))
  onScopeDispose(unsubscribe)
  return state
}
