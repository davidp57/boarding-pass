# Lot ABANDON — « Je donne ma langue au chat »

Status: 🧑 waiting-human
Branch: feat/langue-au-chat → develop

## Problem Statement

Dans certains exercices, l'apprenant qui n'a pas la réponse reste coincé.
Au quiz inversé, la seule issue est « Je l'ai dit », qui n'apparaît qu'après deux essais ratés.
Au dialogue à trous, il faut trouver tous les mots.
Dans la chaîne question-réponse, la réponse modèle ne vient qu'après une réponse refusée.

## Solution

Trois tickets, une PR :

1. **BIZ-063** : le bouton « Je donne ma langue au chat ».
2. **BIZ-064** : « Revoir les mots ratés » à la fin d'un quiz.
3. **TEC-028** : un silence au micro n'est pas une bonne réponse.

## Décisions

Validées par le mainteneur le 2026-12-29.

- L'abandon fait perdre la question, pas l'exercice : pour un seul mot inconnu, un débutant perdrait aussi ses bonnes réponses.
- Il n'y a pas de page de leçon par mot : l'explication s'affiche sur place, et le lien vers l'activité Mots vient à la fin.
  En plein quiz, il ferait perdre la partie en cours.
