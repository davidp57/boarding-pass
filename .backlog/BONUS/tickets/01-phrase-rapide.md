# BIZ-011 — Phrase la plus rapide

Status: ✅ done
Type: feature · P3

## What to build

Une phrase du thème s'affiche ; l'apprenante la dit le plus vite possible ; le micro valide ; le chrono garde le record personnel de chaque phrase.
Série de 5 phrases ; un record battu déclenche une animation.
Sans reconnaissance vocale, l'activité est masquée (le chrono n'a pas de sens en auto-évaluation).

## Acceptance criteria

- [x] Le record ne compte qu'une phrase validée par le micro.

## Avancement

Fondations faites (branche des fondations BONUS) :
- `core/bonus/sprint.ts` : tirage de la série de 5 phrases (`drawSprint`, graine fournie par l'interface), temps crédible entre 300 ms et 60 s (`sprintTime`), record battu (`beatsRecord`).
- Événements `sprint_said` (une phrase validée au micro, avec `ms`) et `sprint_completed` (série finie).
- `computeState` : `bonus.sprintRecords` garde le meilleur temps de chaque phrase ; record battu +5 XP, série +15 XP.

Écran fait (`activities/bonus/SpeedPhrase.vue`) : chrono, animation du record, activité refusée sans reconnaissance vocale.
