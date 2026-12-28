# BIZ-058 — Séance en pause protégée, export dans les réglages

Status: ⬜ ready
Type: fix · P2
Files: `frontend/src/views/HomeView.vue`, `frontend/src/views/SessionView.vue`, `frontend/src/services/savedSession.ts`, `frontend/src/views/settings/AccountSettings.vue`

## Pourquoi

- Lancer une nouvelle séance remplace celle en pause, sans prévenir.
- « Exporter ma progression » a été cherché dans « Mon compte et l'app ».
  Il n'y apparaît que dans la suppression du compte ; le bouton est en bas des Progrès.

## What to build

- Une confirmation avant de remplacer une séance en pause : la reprendre, en commencer une nouvelle, ou annuler.
  Elle vaut pour tous les chemins qui lancent une séance.
- « Exporter ma progression » aussi dans « Mon compte et l'app », avec la même fonction que dans les Progrès.

## Acceptance criteria

- [ ] Aucun chemin ne remplace une séance en pause sans confirmation.
- [ ] Sans séance en pause, rien ne change : pas d'étape en plus.
- [ ] Le bouton d'export est dans « Mon compte et l'app », hors de la suppression du compte.
