# TEC-014 — Liste de mots et classement de difficulté

Status: ⬜ ready
Type: content · P2
Files: `content/vocabulary.json`, `scripts/` (script de classement)

## What to build

Extraire 1 000 mots de la NGSL, calculer la rareté (5 paliers) et le score de prononciation (CMU Pronouncing Dictionary), et produire le squelette de `content/vocabulary.json`.
Le script de classement est commité, pour refaire le calcul.

## Acceptance criteria

- [ ] Licences de la NGSL et du CMU Pronouncing Dictionary vérifiées à la source et citées dans le fichier et dans la doc.
- [ ] 1 000 mots, répartis sur les 5 paliers ; mots des thèmes A1 écartés.
- [ ] Score et pièges de prononciation calculés, puis relus sur un échantillon par palier.
