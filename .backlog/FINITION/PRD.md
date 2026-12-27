# Lot FINITION — Confort d'usage, accessibilité, poids du front, tests

Status: ⬜ ready
Branch: une branche → develop

## Problem Statement

La revue du 2026-12-27 a relevé des défauts qui ne bloquent personne, mais qui usent au quotidien.

- Toutes les tailles de texte sont en pixels (233 déclarations, aucune en `rem`) : le réglage « texte plus grand » du téléphone ne change rien.
- Les réglages tiennent sur une seule page, longue de plusieurs écrans.
- Quitter une séance en cours ne demande aucune confirmation, et la séance repart de zéro.
- L'écran reste allumé seulement dans la mission canapé ; un fichier audio n'est disponible hors ligne qu'après une première écoute.
- Le fichier d'entrée du front pèse 658 Ko (210 Ko compressé) : il embarque les 13 thèmes d'un bloc.
- Le dictionnaire n'a pas de recherche.
- Les tests de bout en bout ne tournent que sur un Chrome d'Android émulé, alors que l'app vise d'abord l'iPhone.

## Solution

Sept tickets, sans dépendance entre eux.

1. **BIZ-052** : texte qui suit le réglage du téléphone, résultats annoncés aux lecteurs d'écran.
2. **BIZ-053** : réglages en sous-pages, apparence au choix.
3. **BIZ-054** : séance qu'on peut reprendre, et qu'on peut faire sans micro.
4. **BIZ-055** : dictionnaire avec recherche et carnet.
5. **TEC-023** : hors ligne et installation (écran allumé, audio, stockage durable).
6. **TEC-024** : poids du front et coût du calcul de l'état.
7. **TEC-025** : tests sur WebKit, accessibilité automatique, parcours hors ligne, seuil de couverture.

## Décisions par défaut

- **vue-i18n est retiré.**
  La bibliothèque est chargée, et aucun écran ne s'en sert : l'app n'existe qu'en français.
  La remettre le jour où une deuxième langue d'interface est décidée coûte moins que la porter en attendant.
- **Le mode « sans micro » ne donne pas les mêmes points qu'une phrase reconnue.**
  Il reprend la règle du repli « Je l'ai dit », qui existe déjà.

## Dépendances

- BIZ-053 retire la liste des thèmes des réglages : BIZ-046 (lot ACCUEIL) doit être fusionné avant.

## Hors champ, à cadrer ensuite

Six idées du document de revue, à trier avec David après ces quatre lots : rappel quotidien par notification, objectif réglable (5, 10 ou 15 minutes), révision des mots difficiles, mode « écoute seule », pause de série, défi à distance.
