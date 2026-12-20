# BIZ-019 — Se réécouter

Status: 🔄 in-progress
Type: feature · P1
Files: `frontend/src/services/voice/recorder.ts`, `frontend/src/components/voice/MicButton.vue`, `docs/architecture.md`, `docs/design-system.md`

## What to build

- Pendant l'écoute du micro, l'app enregistre aussi la voix (`MediaRecorder`), en mémoire seulement, jamais envoyée au serveur.
- Après la tentative, deux boutons côte à côte : « Moi » rejoue l'enregistrement, « Modèle » lit la phrase.
- Une nouvelle tentative remplace l'enregistrement ; l'ancien est libéré.
- Si l'enregistrement et la reconnaissance se gênent sur un navigateur, l'app garde l'enregistrement et propose « Je l'ai dit ».

## Acceptance criteria

- [ ] Tests Vitest de l'enregistreur (simulé) et des boutons.
- [ ] Aucun envoi réseau de l'enregistrement.
- [ ] Ce qui a été vérifié, et ce qui reste à tester sur Chrome Android et Safari iOS, est écrit dans ce ticket.
