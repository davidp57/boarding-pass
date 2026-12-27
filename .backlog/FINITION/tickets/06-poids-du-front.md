# TEC-024 — Poids du front et coût du calcul de l'état

Status: ⬜ ready
Type: feature · P2
Files: `frontend/vite.config.ts`, `frontend/src/core/state/catalog.ts`, `frontend/src/core/state/computeState.ts`, `frontend/src/stores/game.ts`, `frontend/src/services/voice/audio.ts`, `frontend/src/main.ts`, `frontend/package.json`, `scripts/generate_audio.py`, `docs/architecture.md`

## Pourquoi

Build du 2026-12-27 (commit `73b18cf`).

| Fichier | Taille |
|---|---|
| `index.js`, le fichier d'entrée | 658 Ko (210 Ko compressé) |
| index audio des thèmes | 542 Ko |
| dictionnaire | 250 Ko |
| index audio du dictionnaire | 179 Ko |
| tout le JavaScript | 1 852 Ko |

- Le fichier d'entrée embarque les 13 thèmes : un apprenant en a trois à bord au plus.
- `vue-i18n` est chargé, et aucun écran n'appelle `$t`.
- `computeState` relit tout le journal à chaque action.
  Son coût sur un gros journal n'a jamais été mesuré.

## What to build

- **Mesurer d'abord** : le temps de `computeState` sur des journaux de 1 000, 10 000 et 50 000 événements, sur un téléphone de milieu de gamme ou en bridant le processeur.
  Écrire les chiffres ici.
  Au-delà de 50 ms pour 10 000 événements, ajouter un point de reprise : l'état calculé jusqu'à un numéro d'événement, gardé dans IndexedDB.
  En dessous, ne rien faire et le noter.
- **Thèmes à la demande** : le fichier d'entrée garde le sommaire des thèmes (identifiant, titre, accroche, niveaux, nombre de mots).
  Le contenu d'un thème se charge à son ouverture, et entre dans le précache du service worker pour le hors-ligne.
  `computeState` a besoin du catalogue : vérifier ce qu'il lit vraiment avant de découper.
- **Index audio** : un index par thème, chargé avec lui, au lieu d'un seul bloc de 542 Ko.
- **vue-i18n** : retiré (voir le PRD), avec sa configuration.
- **Budget** : la CI échoue si le fichier d'entrée dépasse 300 Ko avant compression.

## Acceptance criteria

- [ ] Les mesures de `computeState` sont écrites dans ce ticket, avec la décision qui en découle.
- [ ] Le fichier d'entrée passe sous 300 Ko ; le tableau avant et après est dans la PR.
- [ ] Hors ligne, après une première visite complète, les 13 thèmes s'ouvrent.
- [ ] Le calcul de l'état donne le même résultat qu'avant sur un journal de référence (test).
- [ ] Les trois parcours Playwright passent.
- [ ] Doc à jour : `docs/architecture.md`.
