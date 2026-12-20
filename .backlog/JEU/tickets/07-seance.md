# BIZ-006 — Séance de 10 minutes et bilan

Status: ⬜ ready
Type: feature · P1
Files: `frontend/src/core/session.ts`, `frontend/src/screens/SessionScreen.vue`, `frontend/src/screens/SessionSummary.vue`

## What to build

- `buildSession(state, catalog, profile)` : révisions dues (8 au plus), 3 à 5 mots nouveaux d'un thème actif, un quiz d'écoute, un dialogue à trous ou une scène, une production orale finale.
  Durée estimée par étape ; le total ne dépasse pas 10 minutes.
- Écran de séance : barre de progression façon vol (départ → arrivée), sortie possible à tout moment sans perdre ce qui est fait.
- Bilan : XP gagnée, niveau, tampons obtenus, série, missions avancées ; `session_completed`.

## Acceptance criteria

- [ ] Sans révision due, la séance se compose quand même de nouveautés.
- [ ] Une séance interrompue garde ses gains.
