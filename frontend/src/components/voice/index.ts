// Voix : lecture (SpeakButton), micro (MicButton) et téléchargement (AudioDownload), branchés sur
// services/voice.

export { default as AudioDownload } from './AudioDownload.vue'
export { default as MicButton } from './MicButton.vue'
export { default as SpeakButton } from './SpeakButton.vue'
export type { MicStatus } from './MicButton.vue'
export { provideAudioHome, useAudioNotice } from './useAudioNotice'
export { useMicHold } from './useMicHold'
export { usePronunciation } from './usePronunciation'
export { provideSilentMode, useSilentMode } from './useSilentMode'
export { useVoiceState } from './useVoiceState'
