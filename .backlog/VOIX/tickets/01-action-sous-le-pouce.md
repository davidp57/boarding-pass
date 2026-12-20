# BIZ-017 — Bouton d'action sous le pouce

Status: 🔄 in-progress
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

- [ ] Sur un iPhone simulé (390 × 664 visibles), le bouton suivant est visible sans défiler, dans chaque activité au micro.
- [ ] Le bouton suivant apparaît à l'endroit exact où était le micro.
- [ ] Sous « animations réduites », aucune transition ne bouge.
- [ ] Vérifié en clair et en sombre.
