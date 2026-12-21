# BIZ-024 — Proposer de monter de niveau

Status: ⬜ ready
Type: feature · P2
Files: `frontend/src/core/`, `frontend/src/views/`

## What to build

Quand un niveau d'un thème est maîtrisé (par exemple 80 % des mots en boîte Leitner 3 ou plus, et ses dialogues réussis), l'accueil et la page du thème proposent de passer ce thème au niveau suivant, ou de monter le niveau du profil.
La proposition ne s'impose jamais et ne revient pas après un refus, sauf au niveau suivant.
La règle de maîtrise vit dans `core/`, pure et testée.

## Acceptance criteria

- [ ] Règle de maîtrise testée, seuils documentés.
- [ ] Un refus n'est pas reproposé.
