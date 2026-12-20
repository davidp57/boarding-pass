# TEC-005 — Services voix

Status: ⬜ ready
Type: feature · P1
Files: `frontend/src/services/tts.ts`, `frontend/src/services/asr.ts`, `frontend/src/components/SpeakButton.vue`, `frontend/src/components/MicButton.vue`, `README.md`

## What to build

- `tts.ts` : choix de la voix selon le réglage (`en-US` ou `en-GB`), repli sur toute voix anglaise ; vitesse 1 et lente (0,7) ; attente du chargement des voix (`voiceschanged`).
- `asr.ts` : détection de `SpeechRecognition` / `webkitSpeechRecognition` ; `lang = en-US`, `maxAlternatives = 5`, `interimResults` pour l'affichage ; gestion des erreurs (`not-allowed`, `no-speech`, `network`) avec un message en français.
- Les deux se déclenchent depuis un geste de l'utilisateur.
- `MicButton` : états écoute, analyse, réussi, à refaire ; bouton « Je l'ai dit » toujours présent quand l'API manque, que le micro est refusé ou après deux échecs.
- Section du README sur les limites des navigateurs (voir architecture).

## Acceptance criteria

- [ ] Sur un navigateur sans reconnaissance, chaque activité reste faisable par « Je l'ai dit ».
- [ ] Un micro refusé ne bloque jamais l'apprenante.
- [ ] La voix suit le réglage du profil.
