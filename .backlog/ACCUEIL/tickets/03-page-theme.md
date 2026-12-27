# BIZ-047 — Page d'un thème : par où continuer, et ce qui est fait

Status: ⬜ ready
Type: feature · P2
Files: `frontend/src/views/ThemeView.vue`, `frontend/src/core/` (nouvelle fonction pure), `frontend/src/core/__tests__/`, `docs/design-system.md`

## Pourquoi

La page d'un thème aligne douze entrées et plus, toutes de même poids : Mots, deux quiz, chaque dialogue en deux modes, les activités « Côté jeu », les bonus de voix, « À deux ».
Seule la ligne « Mots » dit où on en est (« 26 mots à dire, 0 déjà dit »).
Un apprenant qui ouvre un thème ne sait pas par quoi commencer.

## What to build

- **Un bouton « Continuer »** en tête de page, qui ouvre l'activité conseillée et la nomme (« Continuer : quiz d'écoute »).
- **L'activité conseillée** se calcule dans une fonction pure de `src/core/`, à partir de l'état du jeu.
  Ordre proposé, à ajuster à l'écriture : des mots encore jamais dits, puis le quiz, puis le dialogue à trous, puis la scène, puis les révisions dues.
  Quand tout est fait à ce niveau : « Tout est fait à ce niveau », et la proposition de monter si elle s'applique.
- **L'avancement sur chaque ligne** : « nouveau », « en cours » ou « fait », avec un chiffre quand il existe (« 12 sur 26 »).
  Pour un dialogue : scène réussie ou non.
- Les sections restent ; les bonus passent sous un titre replié par défaut si la page dépasse trois écrans.

## Acceptance criteria

- [ ] Tests de la fonction pure : compte neuf, mots commencés, mots finis et quiz non fait, tout fait.
- [ ] La page n'a aucune règle de jeu : elle affiche ce que la fonction renvoie.
- [ ] Vérifié au format mobile (375 × 667), en clair et en sombre : « Continuer » est visible sans défiler.
- [ ] Doc à jour : `docs/design-system.md`.
