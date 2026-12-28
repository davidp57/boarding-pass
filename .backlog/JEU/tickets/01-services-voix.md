# TEC-005 — Services voix

Status: ✅ done
Type: feature · P1
Files: `frontend/src/services/voice/tts.ts`, `frontend/src/services/voice/asr.ts`, `frontend/src/services/voice/state.ts`, `frontend/src/components/voice/SpeakButton.vue`, `frontend/src/components/voice/MicButton.vue`, `README.md`

## What to build

- `tts.ts` : choix de la voix selon le réglage (`en-US` ou `en-GB`), repli sur toute voix anglaise ; vitesse 1 et lente (0,7) ; attente du chargement des voix (`voiceschanged`).
- `asr.ts` : détection de `SpeechRecognition` / `webkitSpeechRecognition` ; `lang = en-US`, `maxAlternatives = 5`, `interimResults` pour l'affichage ; gestion des erreurs (`not-allowed`, `no-speech`, `network`) avec un message en français.
- Les deux se déclenchent depuis un geste de l'utilisateur.
- `MicButton` : états écoute, analyse, réussi, à refaire ; bouton « Je l'ai dit » toujours présent quand l'API manque, que le micro est refusé ou après deux échecs.
- Section du README sur les limites des navigateurs (voir architecture).

## Acceptance criteria

- [x] Sur un navigateur sans reconnaissance, chaque activité reste faisable par « Je l'ai dit ».
- [x] Un micro refusé ne bloque jamais l'apprenante.
- [x] La voix suit le réglage du profil.

## Notes

- 2026-12-20 : la partie logique est faite, sans composant.
  `tts.ts` (voix du réglage, repli sur toute voix anglaise, vitesse lente 0,7, attente de `voiceschanged` bornée à 1,5 s), `asr.ts` (`listen`, `listenAndMatch`, erreurs traduites en français, arrêt au silence, délai maximal de 10 s compté dès que le micro capte, dernier texte provisoire gardé quand aucun résultat final n'arrive) et `state.ts` (état sans Vue : disponibilité, micro refusé ou absent, réseau absent, échecs d'affilée, `needsSelfAssessment()`) sont testés avec des doubles des API du navigateur.
  La section du README sur les navigateurs est écrite.
- Reste : `SpeakButton` et `MicButton`, qui attendent la validation de la maquette.
  Ils s'abonnent à l'état par `subscribeVoiceState`, appellent `detectVoiceSupport()` au montage, et le ticket reste ⬜ jusque-là.
- Les échecs se comptent par phrase : `listenAndMatch` repart de zéro quand la phrase attendue change ; `resetFailures()` sert à repartir de zéro sur une même phrase rejouée.
- 2026-12-20 : `SpeakButton` et `MicButton` livrés dans `frontend/src/components/voice/` (props et événements dans [design-system.md](../../../docs/design-system.md#voix-componentsvoice)).
  `MicButton` passe par écoute, analyse, réussi, à refaire ; « Je l'ai dit » suit `needsSelfAssessment()`.
  `listen` accepte `onSpeechEnd` pour l'état « analyse ».
  Les critères sont couverts par des tests de composant avec des doubles du navigateur ; un essai sur un vrai téléphone reste à faire.
