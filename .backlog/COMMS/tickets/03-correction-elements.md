# BIZ-038 — Correction par éléments

Status: ⬜ ready
Type: feature · P2
Files: `frontend/src/core/`

## What to build

Une fonction pure qui prend le message tiré et la transcription, et rend l'état de chaque élément : juste, faux, absent ou incertain.
Elle réutilise la lecture chiffre par chiffre de BIZ-037.

## Acceptance criteria

- [ ] Aucun nombre faux accepté sur un jeu d'au moins 200 collationnements erronés (chiffre changé, inversé, oublié, valeurs échangées entre deux éléments).
- [ ] La tolérance de prononciation ne change jamais le verdict d'un nombre.
- [ ] Au plus 10 % de collationnements justes refusés, sur au moins 200 messages lus par Kokoro et transcrits par Whisper ; mesure notée ici.
- [ ] Une transcription ambiguë rend « incertain », pas « faux ».
