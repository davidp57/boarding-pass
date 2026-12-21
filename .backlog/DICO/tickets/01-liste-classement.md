# TEC-014 — Liste de mots et classement de difficulté

Status: ⬜ ready
Type: content · P2
Files: `content/vocabulary.json`, `scripts/` (script de classement)

## What to build

Extraire 800 mots de la NGSL et 200 mots familiers UK et US de Wiktionary, calculer la rareté (5 paliers, NGSL seulement) et le score de prononciation (CMU Pronouncing Dictionary), et produire le squelette de `content/vocabulary.json`.
Le script de classement est commité, pour refaire le calcul.

## Acceptance criteria

- [ ] Licences de la NGSL, de Wiktionary et du CMU Pronouncing Dictionary vérifiées à la source et citées dans le fichier et dans la doc.
- [ ] 800 mots courants répartis sur les 5 paliers, 200 mots familiers étiquetés UK, US ou familier, aucun mot vulgaire ; mots des thèmes A1 écartés.
- [ ] Score et pièges de prononciation calculés, puis relus sur un échantillon par palier.
