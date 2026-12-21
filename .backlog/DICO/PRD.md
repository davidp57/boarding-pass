# Lot DICO — Dictionnaire de 1 000 mots hors thème

Status: ⬜ ready
Branch: deux branches (liste, exercice) → develop

## Problem Statement

Les thèmes apportent du vocabulaire en situation, mais en quantité limitée et toujours lié à une histoire.
Pour élargir son vocabulaire, l'apprenante a besoin d'un stock de mots plus grand, classé par difficulté, qu'elle travaille au hasard sans thématique.

## Solution

Demande de David (2026-12-21) : un vocabulaire étendu de 500 à 1 000 mots, classé par difficulté (mots plus rares, prononciation difficile), tiré au hasard dans un exercice « Dictionnaire ».
Les choix ci-dessous sont les recos de la session de contrôle, retenues par défaut ; David peut les revoir avant le lancement.

**Source de la liste.** NGSL (*New General Service List*), environ 2 800 mots classés par fréquence, licence CC BY-SA 4.0.
La licence est vérifiée à la source avant tout usage ; le fichier de mots cite la source et reste sous cette licence (le reste du dépôt reste sous MIT).
Les listes Oxford 3000/5000 et Cambridge sont protégées : on ne les copie pas.

**Deux axes de difficulté, calculés puis relus.**
- Rareté : 5 paliers, d'après le rang NGSL.
- Prononciation : un score des pièges des francophones (*th*, *h* aspiré, voyelles longues et courtes, lettres muettes, accent tonique, *-ed*, *r*), calculé sur les phonèmes du CMU Pronouncing Dictionary (licence libre, vérifiée elle aussi), avec la liste des pièges de chaque mot.

**Volume.** 1 000 mots répartis sur les 5 paliers ; les mots trop simples déjà vus dans les thèmes A1 sont écartés.
Chaque mot : traduction, prononciation figurée, une phrase d'exemple simple avec sa traduction, audio du mot et de l'exemple (environ 2 000 fichiers).

**L'exercice « Dictionnaire ».** Une entrée à part sur l'accueil, hors séance de 10 minutes.
L'apprenante choisit un palier de rareté, et peut filtrer sur « prononciation difficile ».
L'exercice tire 10 mots au hasard dans ce palier, en mélangeant mots nouveaux et mots à revoir.
Pour chaque mot : écouter, répéter en push-to-talk, voir la traduction et l'exemple.
Les mots entrent dans les révisions espacées comme ceux des thèmes.

## Format du fichier

`content/vocabulary.json`, validé par le backend comme les thèmes :

```json
{
  "schemaVersion": 1,
  "source": { "name": "New General Service List", "license": "CC BY-SA 4.0", "url": "…" },
  "words": [
    {
      "id": "dico-thorough",
      "en": "thorough",
      "fr": "minutieux, approfondi",
      "phonetic": "THEU-reu",
      "example": { "en": "She did a thorough check.", "fr": "Elle a fait une vérification minutieuse." },
      "rank": 2154,
      "rarity": 4,
      "pronunciation": { "score": 0.8, "pitfalls": ["th", "silent-letters"] }
    }
  ]
}
```

Les identifiants `dico-<mot>` sont stables : le journal les référence.
Le genre se gère comme dans les thèmes (`{m|f|n}`) quand un exemple parle de l'apprenante.

## Découpage

Deux sessions en parallèle, sur des fichiers séparés, accordées sur le format ci-dessus :

1. TEC-014 et BIZ-035 : la liste (sources, classement, contenu, audio) ;
2. BIZ-036 : l'exercice (validation du format côté backend, écran, tirage, révisions), sur un fichier d'exemple de 20 mots tant que la liste n'est pas mergée.

## Hors champ

- Pas d'ajout du dictionnaire à la séance de 10 minutes (plus tard si David le veut).
- Pas de recherche ni de navigation dans la liste complète.
