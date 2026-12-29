# BIZ-063 — « Je donne ma langue au chat »

Status: ✅ done
Type: feature · P1
Files: `frontend/src/activities/`, `frontend/src/core/state/computeState.ts`, `frontend/src/core/events.ts`, `backend/schemas/events.py`

## What to build

- Quiz inversé, seul ou en fin de séance : le mot, sa prononciation, l'exemple et sa traduction ; 0 point, le quiz continue, le mot est à revoir le jour même.
- Dialogue à trous : les trous restants se remplissent ; rien n'est gagné, le dialogue reste à faire.
- Chaîne question-réponse : la réponse modèle s'affiche, sans perte.

## Acceptance criteria

- [x] Le bouton est là dès le début, avec ou sans micro.
- [x] Un mot jamais dit et abandonné est à revoir sans passer pour dit, et n'avance aucune mission.
- [x] Une séance ne propose pas deux fois ce mot, en révision et parmi les nouveaux.
- [x] Le bouton tient à 320 px de large, avec un texte à 200 %.
- [x] Aucun journal existant ne change de résultat.

## Reste à faire

- [x] Essai sur iPhone, sur la 0.3.0, le 2026-12-29.
