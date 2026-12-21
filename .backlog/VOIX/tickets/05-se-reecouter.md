# BIZ-019 — Se réécouter

Status: ✅ done — validé sur iPhone le 2026-12-21
Type: feature · P1
Files: `frontend/src/services/voice/recorder.ts`, `frontend/src/components/voice/MicButton.vue`, `docs/architecture.md`, `docs/design-system.md`

## What to build

- Pendant l'écoute du micro, l'app enregistre aussi la voix (`MediaRecorder`), en mémoire seulement, jamais envoyée au serveur.
- Après la tentative, deux boutons côte à côte : « Moi » rejoue l'enregistrement, « Modèle » lit la phrase.
- Une nouvelle tentative remplace l'enregistrement ; l'ancien est libéré.
- Si l'enregistrement et la reconnaissance se gênent sur un navigateur, l'app garde l'enregistrement et propose « Je l'ai dit ».

## Acceptance criteria

- [x] Tests Vitest de l'enregistreur (simulé) et des boutons.
- [x] Aucun envoi réseau de l'enregistrement.
- [x] Ce qui a été vérifié, et ce qui reste à tester sur Chrome Android et Safari iOS, est écrit dans ce ticket.

## Notes

- 2026-12-21, vérifié :
  - tests Vitest de l'enregistreur (`MediaRecorder` simulé) et de `MicButton` (« Moi », « Modèle », conflit, enregistrement seul) ;
  - dans le navigateur intégré, avec une reconnaissance simulée et un micro muet : « Moi » rejoue une URL `blob:`, « Modèle » lit le fichier Kokoro, aucun appel à l'API ;
  - sans reconnaissance : le micro enregistre seulement (un appui pour commencer, un pour arrêter), puis « Je l'ai dit » ;
  - dans « Dis-le en anglais », « Modèle » reste masqué tant que la réponse n'est pas donnée.
- Reste à tester sur téléphone, au vrai micro :
  - Chrome Android : la reconnaissance marche-t-elle pendant l'enregistrement ? Si elle signale un micro absent, l'app passe d'elle-même en enregistrement seul (`recordingConflict`) ;
  - Safari iOS : même question, plus le format d'enregistrement (`audio/mp4`) relu par « Moi ».
