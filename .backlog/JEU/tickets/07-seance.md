# BIZ-006 — Séance de 10 minutes et bilan

Status: ✅ done
Type: feature · P1
Files: `frontend/src/core/session.ts`, `frontend/src/core/answers.ts`, `frontend/src/views/SessionView.vue`, `frontend/src/views/session/`, `frontend/e2e/session.spec.ts`

## What to build

- `buildSession(state, catalog, profile)` : révisions dues (8 au plus), 3 à 5 mots nouveaux d'un thème actif, un quiz d'écoute, un dialogue à trous ou une scène, une production orale finale.
  Durée estimée par étape ; le total ne dépasse pas 10 minutes.
- Écran de séance : barre de progression façon vol (départ → arrivée), sortie possible à tout moment sans perdre ce qui est fait.
- Bilan : XP gagnée, niveau, tampons obtenus, série, missions avancées ; `session_completed`.

## Acceptance criteria

- [x] Sans révision due, la séance se compose quand même de nouveautés.
- [x] Une séance interrompue garde ses gains.

## Fait aussi

- Les règles de jeu restées dans les composants passent dans `core/` : réponse orale juste (`spokenAnswerOk`), propositions du quiz (`quizQuestions`), jours joués de la série (`GameState.streak.activeDays`, lus par `StreakCalendar`).
- Un double appui sur « Suivant » sautait une question, un mot ou une réplique, et pouvait faire sauter une étape de la séance : corrigé dans les activités et dans la séance.
- Jouer et activer sont séparés, après un premier essai sur téléphone : l'onglet Thèmes ne sert qu'à jouer (toute la ligne ouvre le thème, avec « › »), l'activation se fait seulement dans Réglages, et l'accueil montre « Mes thèmes » sous le bouton de séance.
