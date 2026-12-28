# BIZ-061 — Onglet « Dico » dans la barre du bas

Status: ⬜ ready
Type: feature · P2
Files: `frontend/src/components/shell/TabBar.vue`, `frontend/src/router/index.ts`, `frontend/src/views/DictionaryView.vue`, `frontend/src/views/HomeView.vue`, `docs/design-system.md`, `docs/architecture.md`

## Pourquoi

Le dictionnaire a 1 000 mots, une recherche et un carnet, et il est rangé sous « Hors thème », assez bas sur l'accueil.
Demandé par le mainteneur le 2026-12-28, qui a choisi cinq onglets plutôt que de remplacer le défi.

## What to build

- Cinq onglets : Accueil, Thèmes, Dico, Défi, Progrès.
  « Défi à deux » devient « Défi » dans la barre seulement ; un lecteur d'écran entend les noms entiers.
- La barre reste affichée pendant la recherche, le carnet et le choix des mots, et disparaît pendant l'exercice.
- L'écran du dictionnaire n'a plus de retour vers l'accueil : c'est un onglet comme les autres.
  Quitter l'exercice ramène au choix des mots.
- Le lien « Hors thème » de l'accueil est retiré.
- Une pastille sur l'onglet montre le nombre de mots à revoir, lue aussi par un lecteur d'écran ; rien quand il n'y en a pas.

## Acceptance criteria

- [ ] Les cinq libellés tiennent à 320 px de large, et avec un texte à 200 %.
- [ ] Aucun bouton ni résultat n'est caché par la barre, clavier ouvert compris.
- [ ] Le nombre de la pastille est celui que l'accueil affichait, sans charger le dictionnaire à l'ouverture de l'app.
- [ ] Le retour du navigateur, pendant un exercice, ne perd pas les mots déjà dits.
