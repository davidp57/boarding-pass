# Lot PILOTE — Thème « Pilote de chasse »

Status: ⬜ ready
Branch: une branche → develop

## Problem Statement

Le mainteneur et sa communauté volent sur DCS, en patrouilles VEAF.
L'anglais radio est le domaine où ils ont le plus envie de progresser, et c'est un anglais très codifié : phrases courtes, toujours les mêmes, collationnement obligatoire.
C'est exactement ce que l'app sait exercer : écouter un modèle, répéter, réussir une scène.

## Solution

Décisions de David (2026-12-21) : un seul thème, « Pilote de chasse » (`fighter-pilot.json`), dont les trois niveaux suivent la progression d'un pilote.

- **A1, les bases de la radio** : alphabet phonétique, chiffres prononcés à la radio (« tree », « fife », « niner »), indicatif, essai radio, collationnement d'un QNH ou d'une piste, « say again », « wilco », « roger », « affirm », « negative ».
- **A2, vol avec l'ATC** : entrée dans la TMA avec l'approche, consignes du contrôleur, passage sur la fréquence de la tour, tour de piste, atterrissage, roulage jusqu'au hangar.
- **B1, mission SEAD avec l'AWACS** : en F-16, l'AWACS donne la picture et guide la patrouille ; annonces des radars et des tirs (« Magnum »), des menaces, des cibles détruites, des contacts ; mission remplie, ravitailleur, retour à la base.
  La quête B1 est cette mission, avec plusieurs fins (mission réussie, bingo fuel avant la fin, menace mal identifiée, etc.).

**Patrouilles et terrains :** les indicatifs sont ceux des patrouilles VEAF (par exemple « Ninja » pour la patrouille de F-16), et les terrains ceux qu'on utilise souvent en mission : Batumi, Incirlik, Ramat David.
Les fréquences, pistes et noms d'organismes suivent ce que DCS donne pour ces terrains ; le thème précise qu'il s'agit d'un entraînement inspiré de DCS, pas d'une procédure réelle de ces terrains.

**Sources :** uniquement de la phraséologie publique réelle.
ATC : manuel de radiotéléphonie de l'OACI (Doc 9432).
AWACS et tactique : recueil OTAN/US des brevity codes (ATP 1-02.1, *Multi-Service Brevity Codes*).
Chaque terme de brevity employé est vérifié dans ce recueil ; le ticket liste les sources consultées.

**Reconnaissance vocale :** Whisper `base.en` peut mal reconnaître « niner », les indicatifs et les fréquences.
La session le mesure avec des enregistrements Kokoro (comme `tests/fixtures/asr/`), signale les cas qui échouent, et propose une solution si besoin (tolérance, variantes acceptées) sans la coder dans ce lot.
David testera en vrai.

## Hors champ

- Pas de procédure réelle d'un terrain (cartes d'approche, fréquences réelles).
- Pas de nouvelle activité : le thème utilise celles qui existent.
