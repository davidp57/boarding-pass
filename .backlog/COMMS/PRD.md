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
Il s'inspire de l'effet radio de SRS, celui que les pilotes entendent en vol : la chaîne de traitement est décrite dans `src/srs_gateway/radio_effect.py` de [VEAF-SRS-Gateway](https://github.com/VEAF/VEAF-SRS-Gateway).
Ce dépôt est sous GPL-3.0 et celui-ci sous MIT : on n'en copie ni le code ni les fichiers son, le filtre et le déclic sont écrits et produits ici.

**Contenu : quatorze modèles, VEAF et DCS**, un échantillon des modes décrits dans [MODES.md](MODES.md).
- Huit pour l'ATC : descente avec QNH, cap, transpondeur, changement de fréquence, entrée en tour de piste, autorisation d'atterrir, remise de gaz, roulage.
- Quatre pour l'AWACS et le ravitailleur : cap d'interception, altitude, passage sur la fréquence du ravitailleur, rejointe.
- Deux pour le JTAC : collationnement d'un 9-line, attaque avec restrictions.
  Le 9-line est le cas le plus dur pour la correction par éléments : beaucoup de nombres, et une partie seulement à collationner.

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

## Intégration à l'écosystème VEAF

Demande de David (2026-12-22) : l'app dédiée devra pouvoir s'intégrer à l'écosystème de la VEAF, en Docker et avec le site web.

**Ce qui existe**, lu dans les dépôts publics le 2026-12-22 :

- [website-2026](https://github.com/VEAF/website-2026) : FastAPI, Vue 3, PostgreSQL, Docker Compose, nginx ; comptes du site avec connexion Discord.
  C'est presque la même pile que Boarding Pass.
- [VEAF-SRS-Gateway](https://github.com/VEAF/VEAF-SRS-Gateway) : un service à part, en Docker, que le site utilise déjà.
  Le site identifie le membre, demande au service un ticket à usage unique, et le navigateur se connecte avec ce ticket.
  Il a aussi des voix françaises (Piper) et les règles de prononciation radio en français, d'après le manuel de phraséologie de la DGAC.

**Cible proposée pour l'app dédiée** :

- une image Docker autonome, configurée par variables d'environnement, derrière le proxy de la VEAF ;
- une adresse à elle et un lien dans le menu du site, plutôt qu'une page intégrée au site : le micro et l'installation en PWA marchent mal dans un cadre (iframe), surtout sur iPhone ;
- pas de second compte : le membre arrive du site avec un ticket à usage unique, comme pour la passerelle SRS ; le secret JWT du site n'est jamais partagé.

**Piste suivante : un contrôleur simulé sur SRS** (idée de David, 2026-12-22).
Le pilote parle dans SRS, depuis son cockpit, sur la fréquence de la tour ; un contrôleur simulé l'entend, vérifie son collationnement et lui répond sur la même fréquence.

```text
pilote (SRS) → passerelle : réception → Whisper → moteur : tirage et correction → passerelle : voix et émission → pilote
```

**Le composant contrôleur** joue l'ATC ou l'AWACS.
Un troisième rôle, le JTAC, complète les deux premiers ; les modes de chacun sont dans [MODES.md](MODES.md).
Pour chaque pilote, il suit une procédure étape par étape (approche, tour, roulage ; contrôle, interception, ravitailleur), et décide quoi dire ensuite : l'instruction suivante, « negative, I say again… » si le collationnement est faux, « say again » s'il n'a pas compris, une relance si le pilote ne répond pas.

- Des règles écrites décident des instructions, pas un modèle de langage : une piste ou une altitude inventée serait pire que pas de contrôleur.
  Un modèle de langage pourrait seulement aider à comprendre une demande libre du pilote ; à étudier le moment venu.
- Il fonctionne d'abord sur un scénario fermé, où le trafic et la météo sont inventés.
  Suivre une vraie mission demande en plus les positions des avions, le vent et la piste en service, fournis par le serveur DCS : c'est indispensable à l'AWACS, dont les annonces doivent correspondre aux vrais contacts.
- Il parle à plusieurs pilotes sur une même fréquence, donc il gère les indicatifs et l'ordre des réponses.

Le tirage (TEC-015) et la correction par éléments (BIZ-038) en sont les deux premières briques.

La passerelle sait déjà recevoir toutes les fréquences, parler sur une fréquence et relayer un navigateur.
Il manque deux choses : sortir l'audio reçu vers un autre service, ce que son API ne propose pas encore, et la transcription, reportée dans ce dépôt.
Le moteur l'appelle comme un service à part, par son API : il reste ainsi sous sa propre licence, sans copie de code.
Les joueurs d'un serveur écouté doivent être prévenus, comme pour l'enregistrement.
Ordre proposé : le prototype, l'app dédiée, puis le contrôleur SRS sur un serveur d'entraînement, l'ATC avant l'AWACS.

**Ce que le prototype doit respecter dès maintenant**, pour ne pas avoir à tout refaire :

- les modèles de messages, le tirage, la correction et l'assemblage audio ne dépendent ni des comptes, ni des thèmes, ni de la séance de Boarding Pass ;
- cette logique est du TypeScript pur, sans rien du navigateur : elle doit tourner aussi sous Node, pour servir un jour au contrôleur SRS ;
- le contenu radio a ses propres fichiers et son propre index audio ;
- aucune adresse ni nom d'hôte dans le code.

**À régler avant l'app dédiée**, pas dans ce lot :

- l'accord des mainteneurs du site et de l'hébergement ;
- la charge de Whisper sur la machine de la VEAF, avec plusieurs pilotes en même temps ;
- la licence de l'app dédiée : GPL-3.0 si elle reprend du code de la passerelle SRS ;
- les résultats des pilotes : gardés dans l'app, ou montrés aussi sur le site.

## Hors champ

- L'app dédiée elle-même, son nom, son adresse et la connexion par le site de la VEAF.
- Le contrôleur simulé sur SRS.
- Le français : il demande un modèle Whisper multilingue et une autre comparaison phonétique.
  Les voix et les règles de prononciation existent déjà dans VEAF-SRS-Gateway.
- La conversation libre avec un contrôleur.
- Toute préparation à une qualification réelle : l'exercice affiche qu'il s'agit d'un entraînement pour la simulation.
