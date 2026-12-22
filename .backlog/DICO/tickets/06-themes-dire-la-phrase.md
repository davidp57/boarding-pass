# BIZ-043 — Thèmes : dire la phrase, sans donner la réponse

Status: ✅ done
Type: feature · P1
Files: `backend/content/schema.py`, `content/themes/*.json`, `frontend/src/core/sentence.ts`, `frontend/src/core/answers.ts`, `frontend/src/activities/`, `scripts/build_vocabulary.py`, `scripts/bench_sentences.py`

## What to build

1. Dans tous les thèmes, faire dire la phrase d'exemple avec le mot appris obligatoire, comme dans le Dictionnaire (BIZ-042).
2. Ne plus donner la réponse dans la question : des traductions répétaient le mot anglais (« bogey : un contact… »).

## Ce qui change dans chaque activité

- **Mots** : la carte montre le mot, sa phrase et leurs traductions, et c'est la phrase qui se dit.
  C'est la carte du Dictionnaire, avec le même code.
- **Quiz d'écoute** : les questions ne changent pas (écouter le mot, choisir son sens).
  Le mot à dire pour finir se dit dans sa phrase.
- **Quiz inverse** (« Comment dit-on en anglais ? ») : l'écran montre le sens français et la phrase anglaise, avec un trou à la place du mot.
  L'apprenant dit la phrase entière.
- **Séance** : la production finale évite les mots que leur traduction donne (« bus »), s'il en reste assez.
- Exigence, journal, révisions et règles de validation ne changent pas.

## Choix

- **Quiz inverse avec une phrase à trou.**
  Faire dire la phrase sans rien montrer demanderait de la connaître par cœur ; la montrer entière donnerait la réponse.
  Le trou garde le but : retrouver le mot à partir du français.
  Les mots que rien ne laisse deviner restent visibles : « Can you ___ her ___ to the airport? » pour « to give someone a ride ».
  Il a toujours la même largeur, et la traduction de la phrase n'apparaît qu'après la réponse, car elle contient parfois le mot anglais (« Magnum »).
  Après un échec, le message du micro peut nommer le mot attendu ; la réponse compte déjà comme fausse.
- **Quand le « mot » est déjà une phrase**, il se dit seul : au moins trois mots écrits, et une phrase entière de son exemple, à la ponctuation près.
  « I need a potion » se dit seul, « nice to meet you » aussi.
- **Vrais mots français** (`bus`, `table`, `hangar`, `alibi`) : la traduction reste.
  La liste est `FRENCH_WORDS`, dans `schema.py` ; le validateur refuse tout autre mot anglais dans une traduction.
- **Le dictionnaire** a des mots de ce genre (`problem`, `question`) ; rien n'y change, car il ne demande jamais « comment dit-on en anglais ? ».

## Traductions réécrites

Aucun texte anglais n'a changé : l'index audio reste le même.

Pilote de chasse : le sens est celui du ticket [BIZ-034](../../PILOTE/tickets/01-pilote-de-chasse.md) ; seul le mot anglais est retiré.
`hostile`, `joker` et `mud` sont aussi un peu reformulés.

| Mot | Avant | Après |
|---|---|---|
| `QNH` | QNH (le calage de l'altimètre) | le calage de l'altimètre |
| `picture` | picture : la situation aérienne, demandée à l'AWACS | la situation aérienne, demandée à l'AWACS |
| `bullseye` | bullseye : le point de référence de la mission (cap et distance depuis ce point) | le point de référence de la mission (cap et distance depuis ce point) |
| `group` | group : des avions proches les uns des autres, annoncés ensemble | des avions proches les uns des autres, annoncés ensemble |
| `bogey` | bogey : un contact dont on ne connaît pas l'identité | un contact dont on ne connaît pas l'identité |
| `declare` | declare : demander l'identité d'un contact | demander l'identité d'un contact |
| `hostile` | hostile : ennemi, et le tir est autorisé | un contact ennemi, sur lequel le tir est autorisé |
| `Magnum` | Magnum : tir d'un missile antiradar ami, un HARM par exemple | tir d'un missile antiradar ami, un HARM par exemple |
| `mud` | mud : une menace sol affichée par le détecteur radar (RWR) | une menace au sol, affichée par le détecteur radar (RWR) |
| `spike` | spike : le radar d'un chasseur vous accroche (alerte du RWR) | le radar d'un chasseur vous accroche (alerte du RWR) |
| `singer` | singer : le RWR détecte le tir d'un missile sol-air | le RWR détecte le tir d'un missile sol-air |
| `defending` | defending : en manœuvre défensive contre un missile sol-air | en manœuvre défensive contre un missile sol-air |
| `splash` | splash : cible détruite, ou impact de l'arme | cible détruite, ou impact de l'arme |
| `winchester` | Winchester : plus aucune munition | plus aucune munition |
| `joker` | joker : carburant au-dessus du bingo, il est temps de penser au retour | carburant au-dessus du minimum : il est temps de penser au retour |
| `bingo` | bingo : le carburant minimum pour rentrer à la base | le carburant minimum pour rentrer à la base |
| `fence in` | fence in : préparer le cockpit avant d'entrer dans la zone de combat | préparer le cockpit avant d'entrer dans la zone de combat |
| `pushing` | pushing : on quitte le point de départ, en route vers l'objectif | on quitte le point de départ, en route vers l'objectif |
| `as fragged` | as fragged : exactement comme prévu au briefing | exactement comme prévu au briefing |

Autres thèmes :

| Thème | Mot | Avant | Après |
|---|---|---|---|
| Soirée jeux de société | `poker face` | visage impassible (poker face) | visage impassible |
| Diablo 4 en coop | `loot` | loot, butin | butin |
| Diablo 4 en coop | `nice loot!` | joli loot ! | joli butin ! |
| Diablo 4 en coop | `respawn` | réapparaître, respawn | réapparaître (après sa mort) |
| Diablo 4 en coop | `to drop` | lâcher (du loot) | lâcher (du butin) |
| Diablo 4 en coop | `cooldown` | cooldown, temps de recharge | temps de recharge |
| Diablo 4 en coop | `the meta` | la méta (les builds à la mode) | les builds à la mode en ce moment |
| Diablo 4 en coop | `to nerf` | nerfer, affaiblir | affaiblir (une compétence, dans une mise à jour) |
| Diablo 4 en coop | `to buff` | buffer, renforcer | renforcer (une compétence, dans une mise à jour) |
| Diablo 4 en coop | `to pull aggro` | prendre l'aggro, attirer les monstres | attirer les monstres sur soi |
| Diablo 4 en coop | `to kite` | kiter (faire courir un monstre en reculant) | se faire poursuivre par un monstre en gardant ses distances |
| Diablo 4 en coop | `to wipe` | wipe (toute l'équipe meurt) | mourir tous ensemble (toute l'équipe) |
| Premier rendez-vous | `ghost someone` | disparaître sans prévenir, ghoster | disparaître sans prévenir, ne plus répondre |
| K-dramas : émotions et relations | `cliffhanger` | cliffhanger, fin à suspense | fin à suspense |
| Sport : salle, boxe, danse, gym | `sparring` | sparring, combat d'entraînement | combat d'entraînement |

## Résultats

Part de phrases justes refusées, en % (2026-12-22, `scripts/bench_sentences.py --deck themes`) :

| Thème | Voix propre, automatique | Voix propre, normale | Accent français, automatique | Accent français, normale |
|---|---|---|---|---|
| Pilote de chasse | 6,9 | 5,2 | 17,2 | 13,8 |
| Se déplacer en ville | 4,2 | 4,2 | 12,5 | 12,5 |
| Courses et santé | 3,1 | 1,0 | 8,3 | 8,3 |
| Diablo 4 en coop | 3,0 | 3,0 | 12,0 | 8,0 |
| Soirée jeux de société | 2,1 | 1,0 | 8,3 | 10,4 |
| Premier rendez-vous | 2,1 | 2,1 | 6,4 | 8,5 |
| Survie zombie | 2,1 | 2,1 | 6,2 | 8,3 |
| Voyage : aéroport et hôtel | 1,9 | 0,9 | 7,4 | 7,4 |
| Sport : salle, boxe, danse, gym | 1,1 | 0,0 | 8,7 | 6,5 |
| Enquête au manoir | 0,0 | 0,0 | 6,4 | 6,4 |
| Restaurant et café | 0,0 | 0,0 | 6,1 | 6,1 |
| Faire connaissance | 0,0 | 0,0 | 4,2 | 6,2 |
| K-dramas : émotions et relations | 0,0 | 0,0 | 2,2 | 0,0 |
| **Tous les thèmes** | **2,1** | **1,6** | **8,3** | **8,0** |

- **Ces voix sont synthétiques : elles ne prédisent pas ce que donnera un vrai francophone.**
- « Automatique » est l'exigence par défaut de chaque niveau : souple en débutant, normale en intermédiaire, stricte en avancé.
- Deux corrections sont venues après la mesure : « $10 » se lit « ten dollars », et « Juliet » vaut « Juliett ».
  Le refus en voix propre passe alors de 2,1 à 1,8 (automatique), et de 6,9 à 5,2 pour « Pilote de chasse ».
  Depuis la revue, neuf expressions de deux mots (« I'm sorry ») se disent dans leur phrase : en normale avec l'accent, le refus passe de 8,0 à 8,2.

**Phrases du thème « Pilote de chasse » les plus mal reconnues** (refusées à l'exigence automatique)

| Mot | Phrase | Ce que Whisper écrit | Voix |
|---|---|---|---|
| `tower` | Batumi Tower, Ninja one one. | « Butchimitawa Ninja 1-1 », « Barumitawa Ninja 1-1 » | une propre, accent |
| `unable` | I said unable because we were too low on fuel. | « I said enable… » | une propre, accent |
| `Juliett` | I spell: Juliett, Echo, Tango. | « Juliet » (accepté depuis), « Julia » | les deux propres, accent |
| `mud` | Two called mud, SA-six, east… | « sausages east », « Two cold mud, SARS-6 East » | les deux propres |
| `call sign` | My call sign is Ninja one one. | « My cool sign… » | une propre |
| `joker` | At joker, we started heading back… | « At Joka… » | une propre |
| `read back` | Ninja one one, read back the QNH. | « read back to Q&A » | accent |
| `niner` | Squawk two niner niner one. | « Skwok 290901 » | accent |
| `say again` | Say again your call sign. | « See you again, your call sign. » | accent |
| `field in sight` | Ten miles out, I called field in sight. | « I couldn't field inside » | accent |
| `bogey` | It stayed a bogey until the AWACS… | « until the wax… » | accent |
| `declare` | …ask the AWACS to declare the group. | « ask your wax to declare… » | accent |
| `picture` | …we asked Darkstar for the picture. | « we asked Dog Stone… » | accent |

Pour `bogey`, `declare` et `picture`, le mot appris est bien entendu : c'est le reste de la phrase qui passe sous l'exigence stricte.

**Vérifié à l'écran**, sans aucun son, en 375 × 667 : les expressions les plus longues de chaque niveau, en clair et en sombre, dans Mots et le quiz inverse.
La carte entière et le micro tiennent à l'écran avant de parler.
Après un échec, le message peut cacher la traduction de la phrase, au bas d'une carte très longue ; la page défile, et le micro reste visible.

## À décider par David

- Relire les traductions réécrites, surtout celles du thème pilote.
- Accepter ou non « good game » pour `gg` : le sens affiché est « bien joué (good game) », mais seul « gg » est accepté.
- Garder ou non l'exigence stricte par défaut au niveau avancé : elle refuse des phrases où le mot appris est bien dit.
  Recommandation : attendre un essai avec une vraie voix avant d'y toucher.

**Limite connue** : une expression qui se dit seule n'a pas de mot obligatoire.
« It's your fault » passe donc pour « it's not your fault » en exigence souple ou normale, comme avant ce ticket.

**Reste à faire, par une personne** : essayer sur l'iPhone, avec une vraie voix.

## Acceptance criteria

- [x] La phrase d'exemple se dit dans tous les thèmes, avec le code du Dictionnaire.
- [x] Un test échoue si un mot d'un thème n'est pas repéré dans sa phrase.
- [x] Le quiz inverse ne donne pas la réponse.
- [x] Le validateur refuse une traduction qui contient le mot anglais, hors liste d'exceptions.
- [x] Taux de refus mesuré par thème, au propre et avec un accent français.
- [x] Micro visible sans défiler en 375 × 667, en clair et en sombre.
- [x] Journal et révisions inchangés.
- [x] Doc mise à jour (`docs/architecture.md`, `docs/design-system.md`, `CLAUDE.md`).
