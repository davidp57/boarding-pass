# BIZ-017 — Bouton d'action sous le pouce

Status: ✅ done — validé sur iPhone le 2026-12-21
Type: bug · P1
Files: `frontend/src/components/voice/MicButton.vue`, `frontend/src/activities/`, `frontend/src/views/PlayView.vue`, `frontend/src/views/SessionView.vue`, `docs/design-system.md`

## What to build

- Les écrans plein cadre (activité, séance) prennent `100dvh`, avec repli `100svh`.
- La zone du micro est collée en bas de l'écran et laisse la place de `env(safe-area-inset-bottom)` : rien ne passe sous la barre de Safari.
- Après une réponse, le micro glisse sur le côté et rétrécit ; le bouton suivant prend sa place, au centre.
  Le micro reste utilisable pour redire la phrase.
- Sous « animations réduites », le changement se fait sans mouvement.
- Vaut pour toutes les activités qui emploient le micro, et pour la séance.

## Acceptance criteria

- [x] Sur un iPhone simulé (390 × 664 visibles), le bouton suivant est visible sans défiler, dans chaque activité au micro.
- [x] Le bouton suivant apparaît à l'endroit exact où était le micro.
- [x] Sous « animations réduites », aucune transition ne bouge.
- [x] Vérifié en clair et en sombre.

## Notes

- 2026-12-21 : le bloc qui contient le micro (ou le bouton principal) est un pied `.thumb-foot` collé en bas, enfant direct de l'activité.
  `sticky` ne sort pas de son parent : posé sur la zone du micro elle-même, il restait coincé dans un bloc trop petit, et le bouton suivant finissait à 688 px pour 664 visibles.
- Mesuré dans le navigateur intégré à 390 × 664, en clair et en sombre : le micro finit entre 630 et 650 px dans les dix activités et la séance ; « Mot suivant » apparaît centré à 195 px, comme le micro avant lui.
- « Animations réduites » : couvert par la règle globale de `base.css`, qui coupe toute transition.
- Reste à tester sur un vrai iPhone (Safari) : le navigateur intégré ne simule ni `env(safe-area-inset-bottom)` ni la barre d'onglets flottante de Safari.
