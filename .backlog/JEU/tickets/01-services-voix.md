# TEC-005 — Services voix

Status: ⬜ ready
Type: feature · P1
Files: `frontend/src/services/voice/tts.ts`, `frontend/src/services/voice/asr.ts`, `frontend/src/services/voice/state.ts`, `frontend/src/components/SpeakButton.vue`, `frontend/src/components/MicButton.vue`, `README.md`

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

## Notes

- 2026-12-20 : la partie logique est faite, sans composant.
  `tts.ts` (voix du réglage, repli sur toute voix anglaise, vitesse lente 0,7, attente de `voiceschanged` bornée à 1,5 s), `asr.ts` (`listen`, `listenAndMatch`, erreurs traduites en français, arrêt au silence, délai maximal de 10 s compté dès que le micro capte, dernier texte provisoire gardé quand aucun résultat final n'arrive) et `state.ts` (état sans Vue : disponibilité, micro refusé ou absent, réseau absent, échecs d'affilée, `needsSelfAssessment()`) sont testés avec des doubles des API du navigateur.
  La section du README sur les navigateurs est écrite.
- Reste : `SpeakButton` et `MicButton`, qui attendent la validation de la maquette.
  Ils s'abonnent à l'état par `subscribeVoiceState`, appellent `detectVoiceSupport()` au montage, et le ticket reste ⬜ jusque-là.
- Les échecs se comptent par phrase : `listenAndMatch` repart de zéro quand la phrase attendue change ; `resetFailures()` sert à repartir de zéro sur une même phrase rejouée.
