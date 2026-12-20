# BIZ-005 — Défi à deux et Fiche conversation

Status: ⬜ ready
Type: feature · P2
Files: `frontend/src/screens/ChallengeScreen.vue`, `frontend/src/screens/ConversationSheet.vue`

## What to build

- **Défi à deux** : le partenaire tient le téléphone de l'apprenante.
  Une question à la fois, en anglais, avec audio ; les aides de réponse sont masquées et se dévoilent d'un geste.
  Boutons « Réussi » et « Encore » ; à la fin, `challenge_completed`.
- **Fiche conversation** : une page par thème, imprimable (feuille de style d'impression) et partageable (Web Share API, repli sur copie du lien) : mots avec prononciation, puis les questions de conversation.

## Acceptance criteria

- [ ] L'impression tient sur une page A4 pour le thème Voyage.
- [ ] Le défi ne compte qu'une fois par thème et par jour.
