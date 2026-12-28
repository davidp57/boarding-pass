# BIZ-056 — Dire toute la phrase, et un message d'erreur juste

Status: ⬜ ready
Type: fix · P1
Files: `frontend/src/components/voice/MicButton.vue`, `frontend/src/activities/`, `frontend/src/core/match.ts`, `docs/architecture.md`

## Pourquoi

Révision de « close call », phrase « That was a close call. One more second and they'd have caught us. ».
L'apprenant dit « close call », seul.
L'app l'entend bien, puis répond : « Il manquait « that was a one more second and they would have caught us ». Réessaie. ».

- Le mot est en gros sur la carte, et rien n'insiste sur la phrase entière.
- Le message recolle des mots qui ne se suivent pas, sous leur forme normalisée (« they would » pour « they'd »).
- Cet essai compte comme un échec : la révision du mot est ratée.

## What to build

- **Consigne** des exercices où l'on dit un mot dans sa phrase : « Garde le doigt sur le micro et dis toute la phrase. ».
- **Mot appris dit seul** : « Oui pour « close call » ! Maintenant, dis toute la phrase. ».
  L'essai ne compte pas comme un échec, ni pour la révision ou le quiz inversé, ni pour le repli « Je l'ai dit ».
- **Un ou deux mots manquants qui se suivent** : le message les cite comme la phrase les écrit.
- **Davantage, ou des mots séparés** : « Il manquait une partie de la phrase. », et les mots manquants sont mis en couleur dans la phrase affichée.
  La couleur ne porte pas seule l'information.
- Les deux derniers points valent aussi pour les répliques des dialogues et des bonus, et pour une phrase validée mais imparfaite.

## Acceptance criteria

- [ ] La règle « mot dit seul » et le choix des mots cités vivent dans `src/core/`, avec leurs tests.
- [ ] Aucun message n'affiche une forme normalisée ni une suite de mots absente de la phrase.
- [ ] Le quiz inversé ne montre pas la réponse avant l'heure par ces messages ou ces couleurs.
- [ ] L'annonce au lecteur d'écran dit la même chose que l'écran, une seule fois.
