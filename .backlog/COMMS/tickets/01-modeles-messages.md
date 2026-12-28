# TEC-015 — Modèles de messages et tirage

Status: 🚫 wontfix — lot clos, voir le [PRD](../PRD.md)
Type: feature · P2
Files: `content/`, `backend/content/`, `frontend/src/core/`

## What to build

Un format de modèle radio (texte, éléments variables, éléments à collationner), validé par le backend, et le tirage d'un message cohérent côté front.
Le tirage est une logique pure de `src/core/`, avec un hasard injectable.
Le contenu est en français ; le format prévoit une langue par modèle, et des équivalents admis par terme (français ou anglais).
Il prévoit aussi les échanges ouverts par le pilote et les messages en plusieurs parties (voir [MODES.md](../MODES.md)), même si le prototype n'exerce que le collationnement.

## Acceptance criteria

- [ ] Le validateur refuse un élément inconnu, un élément à collationner absent du modèle, une piste ou une fréquence hors de la liste du terrain.
- [ ] Tirages testés : valeurs cohérentes avec le terrain, pas deux fois le même message dans une série.
- [ ] Un exemple de check-in ouvert par le pilote et un 9-line en trois parties passent le validateur.
- [ ] Format documenté dans `docs/architecture.md`.
