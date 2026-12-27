# Lot ACCUEIL — Du lien d'invitation à la première phrase

Status: ⬜ ready
Branch: une branche → develop

## Problem Statement

Constaté le 2026-12-27 avec un compte neuf, au format mobile.

1. L'inscription mène à l'accueil, où tout est vide : « Aucun thème à bord ».
2. Le bouton principal, « Lancer une séance de 10 minutes », ouvre un écran qui renvoie aux réglages.
3. Dans les réglages, la section « Thèmes actifs » est plusieurs écrans plus bas.
4. Rien ne demande le prénom, le niveau ni l'accord des titres : l'app dit « Hello, » suivi de l'identifiant, et « Prêt·e ».
5. Le micro n'est essayé qu'au premier mot de la première séance.

Le choix des thèmes est réparti sur trois écrans : l'onglet Thèmes pour jouer, les réglages pour mettre à bord, l'accueil pour « Changer ».
La page d'un thème aligne douze entrées de même poids, sans dire ce qui est fait ni par où continuer.

## Solution

Quatre tickets.

1. **BIZ-045** : un parcours d'accueil en quatre écrans, joué une fois après l'inscription.
2. **BIZ-046** : mettre un thème à bord depuis la liste des thèmes et depuis sa page.
3. **BIZ-047** : la page d'un thème dit par où continuer, et ce qui est fait.
4. **BIZ-048** : le lien d'invitation et les mots de passe, sans mauvaise surprise.

## Décisions par défaut

- **Le parcours d'accueil se joue quand le profil n'a jamais été modifié** (`updatedAt` à sa valeur d'origine, 1970).
  Aucun champ nouveau, aucune migration ; les comptes existants ne le voient pas.
- **Le parcours peut se passer** : un lien « Plus tard » mène à l'accueil, qui garde son message « Aucun thème à bord ».
- **Les réglages gardent la liste des thèmes** dans ce lot.
  Le lot FINITION la retire quand il découpe les réglages en sous-pages.

## Hors champ

- Aucune nouvelle activité, aucun changement des règles du jeu.
- Le rappel quotidien et l'objectif réglable (5, 10 ou 15 minutes) : à cadrer après les quatre lots.
- Le serveur ne change que pour la vérification du lien d'invitation (BIZ-048).
