# TEC-015 — Modèles de messages et tirage

Status: ⬜ ready
Type: feature · P2
Files: `content/`, `backend/content/`, `frontend/src/core/`

## What to build

Un format de modèle radio (texte, éléments variables, éléments à collationner), validé par le backend, et le tirage d'un message cohérent côté front.
Le tirage est une logique pure de `src/core/`, avec un hasard injectable.
Le format ne suppose pas l'anglais, pour laisser la porte ouverte au français.

## Acceptance criteria

- [ ] Le validateur refuse un élément inconnu, un élément à collationner absent du modèle, une piste ou une fréquence hors de la liste du terrain.
- [ ] Tirages testés : valeurs cohérentes avec le terrain, pas deux fois le même message dans une série.
- [ ] Format documenté dans `docs/architecture.md`.
