// Activités du jeu (BIZ-003, BIZ-004). Chacune reçoit son thème, émet `progress` (étape en cours,
// nombre d'étapes) et `done` (petit bilan) : une séance pourra les enchaîner.
// Route de lancement autonome : `/play/:themeId/:activity` (voir `views/PlayView.vue`).

export { default as GapDialogue } from './GapDialogue.vue'
export { default as ListeningQuiz } from './ListeningQuiz.vue'
export { default as PlayScene } from './PlayScene.vue'
export { default as WordCards } from './WordCards.vue'
export { CouchMission, GameChat, RpgQuest } from './bonus'
export { QuestionChain, Shadowing, SpeedPhrase } from './bonus'
export type { ActivityResult } from './shared'

/** Activités lançables par la route `/play/:themeId/:activity`. */
export const ACTIVITY_KINDS = [
  'words',
  'quiz',
  'quiz-reverse',
  'gaps',
  'scene',
  // Bonus de voix : phrase la plus rapide, shadowing, chaîne (`?chain=<id>`)
  'speed',
  'shadowing',
  'chain',
  // Bonus côté jeu : mission canapé, chat de jeu (`?chat=<id>`), quête (`?dialogue=<id>`)
  'couch',
  'chat',
  'quest',
] as const
export type ActivityKind = (typeof ACTIVITY_KINDS)[number]

export function isActivityKind(value: string): value is ActivityKind {
  return (ACTIVITY_KINDS as readonly string[]).includes(value)
}

/** Activités qui jouent un dialogue (`?dialogue=<id>`). */
export function needsDialogue(kind: ActivityKind): boolean {
  return kind === 'gaps' || kind === 'scene'
}
export * from './constants'
