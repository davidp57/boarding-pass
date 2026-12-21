# BIZ-036 — Exercice « Dictionnaire »

Status: ⬜ ready
Type: feature · P2
Files: `backend/content/`, `frontend/src/core/`, `frontend/src/views/`, `frontend/src/activities/`

## What to build

Validation du format `vocabulary.json` côté backend, entrée « Dictionnaire » sur l'accueil, choix du palier ou de la catégorie « Familier », filtre « prononciation difficile », tirage de 10 mots (nouveaux et à revoir), écoute, répétition en push-to-talk, traduction, exemple et étiquette UK / US / familier, révisions espacées.
La logique de tirage vit dans `src/core/`, pure et testée.

## Acceptance criteria

- [ ] Le validateur refuse un fichier mal formé (identifiant en double, palier hors limites, champ manquant).
- [ ] Tirage testé : palier ou catégorie respectés, filtre respecté, mots à revoir mêlés aux nouveaux, aucun doublon dans un tirage.
- [ ] Les mots du dictionnaire entrent dans les révisions et dans les progrès.
- [ ] Vérifié au format mobile, en clair et en sombre, sans aucun son.
- [ ] Doc mise à jour (`docs/architecture.md`, `docs/design-system.md`).
