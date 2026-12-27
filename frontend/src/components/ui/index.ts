// Design system : un seul point d'import pour les écrans et les activités.
// Voir docs/design-system.md pour les props et les conventions.

export { default as BpButton } from './BpButton.vue'
export { default as BpCard } from './BpCard.vue'
export { default as BpIcon } from './BpIcon.vue'
export { default as BoardingPass } from './BoardingPass.vue'
export { default as BottomSheet } from './BottomSheet.vue'
export { default as DepartureBoard } from './DepartureBoard.vue'
export { default as FlapText } from './FlapText.vue'
export { default as IconButton } from './IconButton.vue'
export { default as LiveAnnouncer } from './LiveAnnouncer.vue'
export { default as LoadState } from './LoadState.vue'
export { default as PassportPage } from './PassportPage.vue'
export { default as PassportStamp } from './PassportStamp.vue'
export { default as ScreenHeader } from './ScreenHeader.vue'
export { default as SegmentedControl } from './SegmentedControl.vue'
export { default as StepsBar } from './StepsBar.vue'
export { default as StreakBadge } from './StreakBadge.vue'
export { default as SwitchToggle } from './SwitchToggle.vue'
export { default as TextField } from './TextField.vue'
export { default as ToastHost } from './ToastHost.vue'
export { default as XpBar } from './XpBar.vue'

export { announce, type Announcement } from './announcer'
export { celebrate } from './confetti'
export { playSound, useSounds, type SoundName } from './sounds'
export {
  dismissToast,
  toast,
  toasts,
  type Toast,
  type ToastOptions,
  type ToastTone,
} from './toasts'
export type { IconName } from './icons'
export type * from './types'
