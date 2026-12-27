# BIZ-046 — Mettre un thème à bord depuis la liste et depuis sa page

Status: ⬜ ready
Type: feature · P1
Files: `frontend/src/views/ThemesView.vue`, `frontend/src/views/ThemeView.vue`, `frontend/src/views/HomeView.vue`, `frontend/src/components/ui/DepartureBoard.vue`, `frontend/src/components/themes/departures.ts`, `content/themes/*.json`, `backend/content/schema.py`, `docs/architecture.md`

## Pourquoi

Constaté le 2026-12-27.

- La liste des thèmes ne montre pas lesquels sont à bord.
- La page d'un thème n'a aucun bouton pour le mettre à bord : il faut aller dans les réglages.
- Dans la liste, le titre s'affiche deux fois pour la plupart des thèmes : « SOIRÉE JEUX DE SOCIÉTÉ », puis « Soirée jeux de société ».
- Un compte sans thème voit cinq missions du jour, dont « Joue une scène », impossible sans thème.

## What to build

- **Liste des thèmes** : une pastille « À bord » sur les thèmes du profil, placés en premier.
- **Page d'un thème** : un bouton « Mettre à bord », qui devient « Retirer de mes séances » ; un toast confirme.
- **Accueil** : le lien « Changer » de « Mes thèmes » mène à la liste des thèmes, plus aux réglages.
  Le message « Aucun thème à bord » aussi.
- **Phrase d'accroche** : un champ facultatif `tagline` à la racine d'un thème, une phrase courte qui dit ce qu'on saura faire (« Réserver, embarquer, demander son chemin »).
  La liste l'affiche à la place du titre répété ; sans `tagline`, elle n'affiche le titre qu'une fois.
  Le schéma Pydantic fait foi : y ajouter le champ, régénérer le JSON Schema et les types.
  Écrire la phrase des 13 thèmes.
- **Missions** : l'accueil n'affiche pas de mission tant qu'aucun thème n'est à bord.
  La règle vit dans `src/core/state/` (`drawMissions`), pas dans l'écran.

## Acceptance criteria

- [ ] Mettre à bord depuis la page d'un thème : il apparaît dans « Mes thèmes » de l'accueil, et la séance le propose.
- [ ] Le retirer : il disparaît de l'accueil, sa progression reste.
- [ ] Les 13 thèmes ont leur `tagline` ; le validateur de contenu passe.
- [ ] Test de `computeState` : un profil sans thème n'a aucune mission.
- [ ] Vérifié au format mobile (375 × 667), en clair et en sombre.
- [ ] Doc à jour : `docs/architecture.md` (schéma d'un thème).
