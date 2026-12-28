# BIZ-038 — Correction par éléments

Status: 🚫 wontfix — lot clos, voir le [PRD](../PRD.md)
Type: feature · P2
Files: `frontend/src/core/`

## What to build

Une fonction pure qui prend le message tiré et la transcription, et rend l'état de chaque élément : juste, faux, absent ou incertain.
Elle lit les nombres français dans toutes leurs formes admises, chiffre par chiffre ou en mots, « unité » et « décimale » compris.
BIZ-037 sert de modèle, mais ne vaut que pour l'anglais.

## Acceptance criteria

- [ ] Aucun nombre faux accepté sur un jeu d'au moins 200 collationnements erronés (chiffre changé, inversé, oublié, valeurs échangées entre deux éléments).
- [ ] La tolérance de prononciation ne change jamais le verdict d'un nombre.
- [ ] Au plus 10 % de collationnements justes refusés, sur au moins 200 messages lus par une voix de synthèse et transcrits par le modèle retenu dans TEC-017 ; mesure notée ici.
- [ ] Une transcription ambiguë rend « incertain », pas « faux ».
