# Lot DICO — Dictionnaire de 1 000 mots hors thème

Status: ✅ done
Branch: deux branches (liste, exercice) → develop

## Problem Statement

Les thèmes apportent du vocabulaire en situation, mais en quantité limitée et toujours lié à une histoire.
Pour élargir son vocabulaire, l'apprenante a besoin d'un stock de mots plus grand, classé par difficulté, qu'elle travaille au hasard sans thématique.

## Solution

Demande de David (2026-12-21) : un vocabulaire étendu de 500 à 1 000 mots, classé par difficulté (mots plus rares, prononciation difficile), tiré au hasard dans un exercice « Dictionnaire ».
Choix validés par David le même jour, dont l'ajout du langage familier UK et US et l'avancée par tranches de 1 000 mots.

**Sources de la liste.**
- Mots courants : NGSL (*New General Service List*), environ 2 800 mots classés par fréquence, licence CC BY-SA 4.0.
- Langage familier : Wiktionary (CC BY-SA), catégories « British slang », « American slang » et « informal ».

Les licences sont vérifiées à la source avant tout usage ; le fichier de mots cite ses sources et reste sous CC BY-SA (le reste du dépôt reste sous MIT).
Merriam-Webster, Oxford 3000/5000 et Cambridge sont protégés : on n'en copie rien.
Un dictionnaire peut servir à vérifier un sens ; la traduction et l'exemple sont toujours écrits par nous.

**Deux axes de difficulté, calculés puis relus.**
- Rareté : 5 paliers, d'après le rang NGSL.
  Un mot familier n'a pas de rang : il n'entre dans aucun palier et se travaille dans une catégorie « Familier ».
- Prononciation : un score des pièges des francophones (*th*, *h* aspiré, voyelles longues et courtes, lettres muettes, accent tonique, *-ed*, *r*), calculé sur les phonèmes du CMU Pronouncing Dictionary (licence libre, vérifiée elle aussi), avec la liste des pièges de chaque mot.

**Volume.** Première tranche de 1 000 mots : 800 mots courants répartis sur les 5 paliers et 200 mots familiers UK et US ; les mots trop simples déjà vus dans les thèmes A1 sont écartés.
Chaque mot : traduction, prononciation figurée, une phrase d'exemple simple avec sa traduction, audio du mot et de l'exemple (environ 2 000 fichiers, 29 Mo, une construction d'image plus longue d'environ 25 minutes, une seule fois).
Les mots familiers portent une étiquette : UK, US ou familier.
Pas de mot vulgaire ni insultant.
Le format et le script acceptent d'autres tranches sans rien refaire : un lot DICO-2 ajoutera 1 000 mots, une fois la qualité de la première tranche jugée à l'usage.

**L'exercice « Dictionnaire ».** Une entrée à part sur l'accueil, hors séance de 10 minutes.
L'apprenante choisit un palier de rareté ou la catégorie « Familier », et peut filtrer sur « prononciation difficile ».
L'exercice tire 10 mots au hasard dans ce choix, en mélangeant mots nouveaux et mots à revoir.
Pour chaque mot : voir la traduction et l'exemple, écouter le mot et la phrase, puis dire la phrase en push-to-talk, où le mot appris est obligatoire (BIZ-042 ; la première version faisait dire le mot seul).
Les mots entrent dans les révisions espacées comme ceux des thèmes.

## Format du fichier

`content/vocabulary.json`, validé par le backend comme les thèmes :

```json
{
  "schemaVersion": 1,
  "sources": [
    { "id": "ngsl", "name": "New General Service List", "license": "CC BY-SA 4.0", "url": "…" },
    { "id": "wiktionary", "name": "Wiktionary", "license": "CC BY-SA 4.0", "url": "…" }
  ],
  "words": [
    {
      "id": "dico-thorough",
      "en": "thorough",
      "fr": "minutieux, approfondi",
      "phonetic": "THEU-reu",
      "example": { "en": "She did a thorough check.", "fr": "Elle a fait une vérification minutieuse." },
      "source": "ngsl",
      "register": "standard",
      "rank": 2154,
      "rarity": 4,
      "pronunciation": { "score": 0.8, "pitfalls": ["th", "silent-letters"] }
    }
  ]
}
```

Les valeurs de l'exemple sont illustratives.
`register` vaut `standard`, `informal`, `uk` ou `us` ; `rank` et `rarity` valent `null` hors `standard`.
Les identifiants `dico-<mot>` sont stables : le journal les référence.
Le genre se gère comme dans les thèmes (`{m|f|n}`) quand un exemple parle de l'apprenante.

## Découpage

Deux sessions en parallèle, sur des fichiers séparés, accordées sur le format ci-dessus :

1. TEC-014 et BIZ-035 : la liste (sources, classement, contenu, audio) ;
2. BIZ-036 : l'exercice (validation du format côté backend, écran, tirage, révisions), sur un fichier d'exemple de 20 mots tant que la liste n'est pas mergée.

Ajouts après l'usage : BIZ-041 (réglages du micro), BIZ-042 (dire la phrase), BIZ-043 (la même chose dans les thèmes) et BIZ-044 (le shadowing et les activités bonus).

## Hors champ

- Pas de deuxième tranche de mots (lot DICO-2, plus tard).
- Pas d'ajout du dictionnaire à la séance de 10 minutes (plus tard si David le veut).
- Pas de recherche ni de navigation dans la liste complète.
