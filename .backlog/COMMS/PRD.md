# Lot COMMS — Prototype d'entraînement au collationnement radio

Status: 🚫 wontfix — l'idée continue dans [VEAF-Academy](https://github.com/VEAF/VEAF-Academy)
Branch: une pour TEC-017, une pour le reste → develop
Ordre : TEC-017 seul, puis décision de David, puis le reste

**Clos le 2026-12-28** (décision de David) : rien ne se fera dans Boarding Pass.
Les fichiers de ce lot restent en place, car la doc de VEAF-Academy y renvoie.

Avant la clôture, le lot était en attente (décision de David, 2026-12-22) : on se concentre sur Boarding Pass, ce lot est seulement préparé.
Reprendre par le résultat de TEC-017, puis par les enregistrements de vraies voix ; ne rien lancer sans son accord.
L'idée du simulateur complet est rangée côté VEAF : [VEAF/website-2026#358](https://github.com/VEAF/website-2026/issues/358).
Elle a un double objectif (David, 2026-12-22) : les communications radio, et les **procédures**.
Exemples de procédures : intégration dans une CTR, tour de piste, schéma d'attaque au sol, grinder CAP, wild weasel et SEAD.
Un schéma animé demande à chaque étape de décider quoi faire et de suivre la procédure radio.
Ce prototype ne couvre que la radio.

## Problem Statement

Les pilotes DCS de la VEAF veulent s'entraîner aux communications radio, en français.
Sur leurs fréquences, on parle français avec le vocabulaire aéronautique et militaire, dont une partie est anglaise : on dit « vent arrière » et pas « downwind », mais « Splash 3 » quand on a détruit un avion ennemi.
Aucun outil ne les fait travailler comme ça.

Le moteur de Boarding Pass ne le fait pas non plus.
Ses phrases sont fixes : à la troisième fois, on récite la réponse sans écouter.
Il juge la ressemblance globale : un collationnement avec une piste fausse ressemble presque au bon, et peut passer.
Enfin, sa reconnaissance vocale ne connaît que l'anglais.

## Solution

Demande de David (2026-12-22) : savoir si le moteur de Boarding Pass peut porter une app dédiée à l'entraînement radio des pilotes de la VEAF.
**La langue de travail est le français radio de la VEAF, termes anglais compris.**
L'anglais vient après, avec le même moteur.

Avant de créer l'app, un prototype vérifie trois paris techniques, dans cet ordre :

1. la reconnaissance vocale comprend un pilote qui parle français avec des termes anglais (TEC-017) ;
2. des messages variables, dits par une voix compréhensible (TEC-015, TEC-016) ;
3. une correction par éléments (BIZ-038).

Le premier est le plus risqué : s'il échoue, le reste n'a pas de sens.
**TEC-017 se fait donc seul, avant les autres tickets**, et David décide de la suite sur ses mesures.

**Où vit le prototype.** Dans l'instance de Boarding Pass, sur une page à part (`/radio`), sans lien depuis l'accueil : elle réutilise les comptes, le push-to-talk et le serveur.
Elle n'a rien à faire dans le parcours de quelqu'un qui apprend l'anglais.

**L'exercice « Collationnement ».** Le contrôleur donne une instruction tirée au hasard, le pilote la collationne au micro, l'app vérifie chaque élément et dit lequel manque ou est faux.
Une série compte 8 instructions.
Le texte de l'instruction est caché par défaut, un bouton l'affiche ; « Répétez » la fait redire, comme à la radio.

**Des messages variables.** Une instruction est un modèle avec des éléments variables :

```text
Modèle      {indicatif}, descendez {altitude} pieds, QNH {qnh}
Tirage      Ninja unité unité, descendez trois mille pieds, QNH mille treize
Attendu     altitude 3000 · QNH 1013 · indicatif Ninja 1-1
```

Les tirages sont cohérents : une piste existe sur le terrain choisi, une fréquence appartient à l'organisme appelé, un cap va de 001 à 360.

**Une correction par éléments.** Chaque élément attendu est jugé séparément : juste, faux ou absent.
Un nombre faux est toujours refusé, quel que soit le réglage de tolérance.
La tolérance ne joue que sur les mots.
L'ordre des éléments et les mots de liaison ne comptent pas.
Toutes les façons admises de dire un nombre sont acceptées : « piste treize » et « piste unité trois », « mille treize » et « unité zéro unité trois ».
Un terme a ses équivalents admis, déclarés dans le contenu : l'app ne pénalise pas un terme anglais correct là où la VEAF en dit un français, elle signale l'usage.
Quand la transcription est ambiguë, l'app dit « Je n'ai pas compris » et fait répéter : elle n'annonce pas une faute dont elle n'est pas sûre.

**L'audio par assemblage.** En français radio, une altitude, un QNH et une piste se disent en mots, un cap et une fréquence chiffre par chiffre.
Les valeurs possibles sont en nombre limité : chaque valeur d'élément est un morceau généré d'avance (« trois mille pieds », « mille treize », « cap zéro six zéro »), et le message enchaîne ses morceaux.
Les voix françaises sont celles de Piper, déjà employées par [VEAF-SRS-Gateway](https://github.com/VEAF/VEAF-SRS-Gateway), dont David a réglé la prononciation à l'oreille : sigles, nombres, alphabet OTAN, coordonnées.
Un filtre radio, inspiré de l'effet de SRS que les pilotes entendent en vol, masque les raccords et se coupe dans l'exercice.

**Licence.** La passerelle est sous GPL-3.0, ce dépôt sous MIT.
David est le seul auteur des commits de la passerelle : il peut autoriser la reprise de ses règles de prononciation sous MIT, accord à lui demander avant TEC-016.
Le filtre radio, lui, reproduit le traitement du client SRS, sous GPL-3.0 d'un autre auteur : on écrit le nôtre, sans copier ni son code ni ses sons.

**Contenu : quatorze modèles**, un échantillon des modes décrits dans [MODES.md](MODES.md).
- Huit pour l'ATC : descente avec QNH, cap, transpondeur, changement de fréquence, entrée en tour de piste, autorisation d'atterrir, remise de gaz, roulage.
- Quatre pour l'AWACS et le ravitailleur : cap d'interception, altitude, passage sur la fréquence du ravitailleur, rejointe.
- Deux pour le JTAC : collationnement d'un 9-line, attaque avec restrictions.
  Le 9-line est le cas le plus dur pour la correction par éléments : beaucoup de nombres, et une partie seulement à collationner.

Terrains : Batumi, Incirlik, Ramat David ; indicatifs des patrouilles VEAF.
Les sources et leur ordre de priorité sont dans [MODES.md](MODES.md).

## Ce qui décidera de la suite

| Mesure | Seuil |
|---|---|
| Nombre faux accepté, sur un jeu de collationnements volontairement erronés | 0 |
| Élément mal transcrit, voix réelles, phrases mixtes français et anglais (TEC-017) | 10 % au plus |
| Attente après la fin de la phrase | 3 s au plus |
| Collationnement juste refusé, voix de synthèse | 10 % au plus |
| Collationnement juste refusé, David et deux ou trois pilotes de la VEAF en vrai | 20 % au plus |
| Voix assemblée jugée compréhensible à l'oreille | David et les pilotes |

Les seuils sont ceux de la session de contrôle, à ajuster après les premiers essais.
Si le prototype convient, un autre lot préparera l'app dédiée : moteur commun, seconde app dans le même dépôt, son contenu et son adresse.
Sinon, on s'arrête là, sans avoir construit l'app.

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
- la charge de la reconnaissance vocale sur la machine de la VEAF, avec plusieurs pilotes en même temps ;
- la licence de l'app dédiée : GPL-3.0 si elle reprend du code de la passerelle SRS ;
- les résultats des pilotes : gardés dans l'app, ou montrés aussi sur le site.

## Hors champ

- L'app dédiée elle-même, son nom, son adresse et la connexion par le site de la VEAF.
- Le contrôleur simulé sur SRS.
- L'anglais : le moteur et le format le permettent, aucun contenu n'est écrit dans ce lot.
- La conversation libre avec un contrôleur.
- Toute préparation à une qualification réelle : l'exercice affiche qu'il s'agit d'un entraînement pour la simulation.
