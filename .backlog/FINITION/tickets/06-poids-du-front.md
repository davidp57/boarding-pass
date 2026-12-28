# TEC-024 — Poids du front et coût du calcul de l'état

Status: ✅ done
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

## Mesures et décisions (2026-12-27)

### `computeState`

Banc : `node scripts/bench-state.mjs`, depuis `frontend/`.
Le processeur est bridé dans Chromium par `Emulation.setCPUThrottlingRate` ; ÷4 est le réglage de Chrome pour un téléphone de milieu de gamme, ÷6 pour l'entrée de gamme.
Le journal est mélangé, comme le rend IndexedDB.
Médiane de 15 calculs.

| Événements | Avant : ÷1 / ÷4 / ÷6 | Après : ÷1 / ÷4 / ÷6 |
|---|---|---|
| 1 000 | 5 / 22 / 35 ms | 1 / 4 à 6 / 10 à 11 ms |
| 10 000 | 18 / 103 / 165 ms | 8 / 39 à 45 / 67 à 77 ms |
| 50 000 | 81 / 470 / 735 ms | 30 à 46 / 195 à 244 / 364 à 404 ms |

- Avant, le seuil de 50 ms était dépassé.
  La cause était dans le calcul : décalages du fuseau relus à chaque fois, mots du thème reparcourus à chaque mot dit, tri par fonction de comparaison, `Date.parse`.
- **Décision : pas de point de reprise.**
  Après correction, 10 000 événements passent sous 50 ms à ÷4, avec peu de marge : un premier calcul, à froid, a pris de 51 à 69 ms.
  À ÷6, le seuil reste dépassé.
- Non traité : le store `game` relit tout le journal dans IndexedDB à chaque action.
  Un relevé isolé donne 250 à 370 ms pour 10 000 événements, plus que le calcul.

### Tailles

| Fichier | Avant (`034b5c1`) | Après |
|---|---|---|
| Fichier d'entrée | 683 Ko (221 Ko compressé) | 225 Ko (80 Ko compressé) |
| Index audio des thèmes | 556 Ko (217 Ko compressé) | dans chaque thème |
| Un thème et son index audio | — | 54 à 76 Ko ; 217 Ko pour « Pilote de chasse » |
| Dictionnaire | 257 Ko | 257 Ko |
| Index audio du dictionnaire | 183 Ko | 184 Ko |
| Tout le JavaScript | 1 941 Ko | 1 947 Ko |

La colonne « Après » compte aussi les PR #46 et #47, arrivées entre les deux mesures : le découpage seul donnait 216 Ko pour l'entrée.

- Le sommaire porte aussi les identifiants des mots et des dialogues, les missions et le nombre de questions : `computeState` et l'accueil les lisent.
- L'index audio est découpé par le front, à la construction ; `scripts/generate_audio.py` et `content/audio-index.json` n'ont pas changé.
- Le budget de 300 Ko est tenu par `npm run size`, lancé par `npm run build` et par la CI.
- La mise à jour a aussi été essayée avec deux versions construites : app ouverte pendant la mise à jour, puis app mise à jour et réseau coupé, 13 thèmes ouverts.

## Acceptance criteria

- [x] Les mesures de `computeState` sont écrites dans ce ticket, avec la décision qui en découle.
- [x] Le fichier d'entrée passe sous 300 Ko ; le tableau avant et après est dans la PR.
- [x] Hors ligne, après une première visite complète, les 13 thèmes s'ouvrent.
- [x] Le calcul de l'état donne le même résultat qu'avant sur un journal de référence (test).
- [x] Les trois parcours Playwright passent.
- [x] Doc à jour : `docs/architecture.md`.
