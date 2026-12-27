// Boutons voix : lecture (SpeakButton) et micro (MicButton), branchés sur services/voice.

export { default as MicButton } from './MicButton.vue'
export { default as SpeakButton } from './SpeakButton.vue'
export type { MicStatus } from './MicButton.vue'
export { useMicHold } from './useMicHold'
export { usePronunciation } from './usePronunciation'
export { provideSilentMode, useSilentMode } from './useSilentMode'
export { useVoiceState } from './useVoiceState'
