# Lot COMMS — Prototype d'entraînement au collationnement radio

Status: ⬜ ready
Branch: une branche → develop
Dépend de : BIZ-037 (chiffres radio dans le comparateur)

## Problem Statement

Les pilotes DCS de la VEAF veulent s'entraîner aux communications radio.
Le thème « Pilote de chasse » enseigne les phrases, mais elles sont fixes : à la troisième fois, on récite la réponse sans écouter.
De plus, l'app juge la ressemblance globale de la phrase : un collationnement avec une piste fausse ressemble presque au bon, et peut passer.

## Solution

Demande de David (2026-12-22) : savoir si le moteur de Boarding Pass peut porter une app dédiée à l'entraînement radio, pour les pilotes DCS de la VEAF d'abord.
Avant de créer cette app, un prototype en anglais, dans Boarding Pass, vérifie les deux paris techniques : des messages variables et une correction par éléments.

**L'exercice « Collationnement ».** Le contrôleur donne une instruction tirée au hasard, l'élève la collationne au micro, l'app vérifie chaque élément et dit lequel manque ou est faux.
Une série compte 8 instructions.
Le texte de l'instruction est caché par défaut, un bouton l'affiche ; « Say again » la fait répéter, comme à la radio.

**Des messages variables.** Une instruction est un modèle avec des éléments variables :

```text
Modèle      {callsign}, descend to altitude {altitude} feet, QNH {qnh}
Tirage      Ninja one one, descend to altitude three thousand feet, QNH one zero one three
Attendu     altitude 3000 · QNH 1013 · indicatif Ninja 1-1
```

Les tirages sont cohérents : une piste existe sur le terrain choisi, une fréquence appartient à l'organisme appelé, un cap va de 001 à 360.

**Une correction par éléments.** Chaque élément attendu est jugé séparément : juste, faux ou absent.
Un nombre faux est toujours refusé, quel que soit le réglage de tolérance.
La tolérance ne joue que sur les mots.
L'ordre des éléments et les mots de liaison ne comptent pas.
Quand Whisper rend un résultat ambigu, l'app dit « Je n'ai pas compris » et fait répéter : elle n'annonce pas une faute dont elle n'est pas sûre.

**L'audio par assemblage.** Les messages variables ne peuvent pas être tous enregistrés d'avance.
À la radio, les nombres se disent chiffre par chiffre : le message s'assemble à partir de morceaux générés avec Kokoro à la construction de l'image (débuts de phrase, chiffres, indicatifs, noms de terrain).
Un filtre radio (bande passante étroite, léger souffle, déclic d'émission), en Web Audio, masque les raccords.
Il se coupe dans l'exercice.

**Contenu : douze modèles, VEAF et DCS.**
- Huit pour l'ATC : descente avec QNH, cap, transpondeur, changement de fréquence, entrée en tour de piste, autorisation d'atterrir, remise de gaz, roulage.
- Quatre pour l'AWACS et le ravitailleur : cap d'interception, altitude, passage sur la fréquence du ravitailleur, rejointe.

Indicatifs, terrains et sources sont ceux du lot PILOTE (Ninja, Darkstar, Texaco ; Batumi, Incirlik, Ramat David).
Les éléments à collationner suivent SERA.8015 pour l'ATC et le CAP 413.
Chaque terme tactique est vérifié dans ATP 1-02.1 ; un terme absent du recueil est écarté.

## Ce qui décidera de la suite

| Mesure | Seuil |
|---|---|
| Nombre faux accepté, sur un jeu de collationnements volontairement erronés | 0 |
| Collationnement juste refusé, voix de synthèse | 10 % au plus |
| Collationnement juste refusé, David et deux ou trois pilotes de la VEAF en vrai | 20 % au plus |
| Voix assemblée jugée compréhensible à l'oreille | David et les pilotes |

Les seuils sont ceux de la session de contrôle, à ajuster après les premiers essais.
Si le prototype convient, un autre lot préparera l'app dédiée : moteur commun, seconde app dans le même dépôt, son contenu et son adresse.
Sinon, l'exercice reste un complément du thème « Pilote de chasse ».

## Hors champ

- L'app dédiée elle-même, son nom et son adresse.
- Le français : il demande un modèle Whisper multilingue, d'autres voix et une autre comparaison phonétique.
- La conversation libre avec un contrôleur.
- Toute préparation à une qualification réelle : l'exercice affiche qu'il s'agit d'un entraînement pour la simulation.
