# BIZ-003 — Activités Mots et Quiz d'écoute

Status: ⬜ ready
Type: feature · P1
Files: `frontend/src/activities/WordCards.vue`, `frontend/src/activities/ListeningQuiz.vue`

## What to build

- **Mots** : cartes avec l'anglais, la prononciation approchée, le français, l'exemple ; boutons « Écouter », « Lentement », « À toi ».
  Un mot dit produit `word_said` ; en révision, `word_reviewed` avec le résultat.
- **Quiz d'écoute** : l'app lit un mot ou une phrase, l'apprenante choisit le sens parmi 4 propositions tirées du même thème.
  Variante inverse : elle voit le français et dit l'anglais au micro.
  Chaque réponse produit `quiz_answered`, la fin `quiz_completed` (avec `perfect`).
- Retour immédiat et joyeux à chaque réussite (animation, son court si activé), jamais infantilisant.
- Chaque activité se termine par une production orale.

## Acceptance criteria

- [ ] Toutes les propositions du quiz sont distinctes et viennent du thème.
- [ ] La variante inverse fonctionne aussi avec « Je l'ai dit ».
