# BIZ-034 — Thème « Pilote de chasse »

Status: ✅ done
Type: content · P2
Files: `content/themes/fighter-pilot.json`

## What to build

Un thème à trois niveaux : A1 bases de la radio, A2 vol avec l'ATC de la TMA au hangar, B1 mission SEAD en F-16 avec l'AWACS jusqu'au ravitailleur.
Indicatifs VEAF (« Ninja »), terrains Batumi, Incirlik, Ramat David.
Volume, sources et règles : voir le PRD du lot.

## Acceptance criteria

- [x] Le fichier passe le validateur de thèmes (schéma v2).
- [x] Chaque terme de phraséologie et de brevity est vérifié dans le Doc 9432 de l'OACI ou l'ATP 1-02.1 ; les sources sont listées ici.
- [x] Relecture faite : anglais radio exact et du bon niveau, français soigné, genre accordé.
- [x] Audio généré et vérifié par durée et format ; « niner », chiffres et indicatifs lus correctement par Kokoro.
- [x] Reconnaissance Whisper mesurée sur les termes à risque ; résultat noté ici.

## Livré

Trois niveaux dans `content/themes/fighter-pilot.json`, indicatif de l'apprenant « Ninja one one ».

- **A1, bases de la radio** (Batumi) : 24 mots (alphabet radio, « niner », « tree », « fife », « decimal », QNH, indicatif, essai radio, « readability five », « roger », « wilco », « affirm », « negative », « say again », « standby », « read back »), 2 dialogues (essai radio, départ), 6 questions de défi, 3 missions, une mission canapé.
- **A2, vol avec l'ATC** (Incirlik, Ramat David) : 16 phrases, 3 dialogues (approche jusqu'au passage sur la tour, tour de piste et roulage jusqu'au hangar, remise de gaz à Ramat David en scène à choix), 6 questions, 3 missions.
- **B1, mission SEAD** : 18 termes de brevity, la scène « La picture de Darkstar », la quête « Mission SEAD » à six fins (mission accomplie, bingo avant la fin, menace mal identifiée, chasse aux MiG, abattu par le SAM, retour à sec), 6 questions, 3 missions.

Chaque décor de dialogue A2 et B1 précise qu'il s'agit d'un entraînement inspiré de DCS, pas d'une procédure réelle : le schéma n'a pas de champ de description du thème.

À l'A1, « tree » et « fife » s'écrivent ainsi seulement sur leur carte, pour apprendre la prononciation radio ; partout ailleurs, les chiffres gardent leur orthographe (« three », « five »), sauf « niner », écrit tel quel comme dans l'usage.

## Sources

- **Phraséologie ATC.** Le Doc 9432 de l'OACI est payant et je n'en ai pas trouvé de copie publique lisible. J'ai donc vérifié dans deux textes publics qui le reprennent :
  - le règlement européen SERA (UE 923/2012), section 14, sur la bibliothèque réglementaire de l'autorité britannique : mots standard (SERA.14045), alphabet (SERA.14020), transmission et prononciation des nombres (SERA.14035, SERA.14040), essai radio et échelle de lisibilité (SERA.14070) ;
  - le manuel de radiotéléphonie CAP 413 de l'autorité britannique, édition 24 (en vigueur au 1er juillet 2026), pour les phrases d'aérodrome.
- **Brevity.** ATP 1-02.1 / MCRP 3-30B.1 / NTTP 6-02.1 / AFTTP 3-2.5, *Multi-Service Brevity Codes*, édition de mai 2020 avec le changement 1 (avril 2021), copie publique non officielle. Les éditions 2023 et 2025 n'étaient pas accessibles (sites officiels en 403 ou 404).
- **Données DCS.** Fichiers d'aérodromes de pydcs (`dcs/terrain/caucasus/airports.py`, `dcs/terrain/syria/airports.py`), indicatifs par défaut de pydcs (`dcs/planes.py`, `dcs/countries.py`) et wiki Hoggit.

### Termes vérifiés

| Terme | Source | Remarque |
|---|---|---|
| affirm, negative, roger, wilco, say again, standby, read back, confirm, I say again, contact, out, approved, unable, correct | SERA.14045 | |
| how do you read, radio check, readability five | SERA.14070, CAP 413 §2.93-2.94 | « read you five » n'y figure pas : écarté |
| alfa, charlie, juliett, quebec, zulu (et l'alphabet entier) | SERA.14020 | |
| tree, fife, niner, decimal, hundred, thousand ; chiffre par chiffre pour indicatif, piste, cap, QNH, transpondeur ; fréquence à quatre chiffres si les deux derniers sont des zéros | SERA.14035, SERA.14040 | |
| station calling … say again your callsign | CAP 413 §2.53 | |
| ready for departure, line up and wait, cleared for take-off | CAP 413 ch. 4 | |
| report passing altitude … feet, squawk, descend to altitude … feet QNH … | CAP 413 ch. 3, 6, 7 | |
| identified | CAP 413 §5.4-5.6 | « radar contact » n'y figure pas : écarté |
| turn right heading … degrees | CAP 413 ch. 6 | |
| report aerodrome in sight ; field in sight | CAP 413 §4.43 | « report field in sight » n'y figure pas |
| request join | CAP 413 §3.28, §6.14 | « inbound for landing » n'y figure pas : écarté |
| contact tower …, number one | CAP 413 §4.18, ch. 6 | |
| join righthand / lefthand downwind runway …, report downwind, report final, final | CAP 413 §4.42-4.51 | « righthand » en un mot, comme dans le manuel |
| cleared to land, wind … degrees … knots | CAP 413 ch. 4 | |
| go around, going around | CAP 413 §4.64-4.66 | |
| vacate left / right, taxi to … via …, hold position, holding | CAP 413 ch. 4 | « continue taxi » n'y figure pas : écarté |
| PICTURE, GROUP, BULLSEYE, BOGEY, DECLARE, HOSTILE | ATP 1-02.1 p. 35, 23, 8, 6, 15, 25 | |
| MAGNUM [système, position] | ATP 1-02.1 p. 30 | tir d'un missile antiradar ami |
| MUD [type, direction], SPIKE [direction], SINGER [type, direction] | ATP 1-02.1 p. 32, 48, 45 | |
| DEFENDING [direction], SPLASH | ATP 1-02.1 p. 16, 48 | SPLASH : cible détruite ou impact de l'arme |
| WINCHESTER, JOKER, BINGO | ATP 1-02.1 p. 58, 28, 5 | |
| FENCE IN, PUSHING, AS FRAGGED, COMMIT, TRACK [direction], VISUAL | ATP 1-02.1 p. 19, 38, 3, 13, 55, 57 | |
| [système] ACTIVE, BITTERSWEET, ABORT | ATP 1-02.1 p. 1, 6, 2 | |

Écartés car absents du recueil : SHACK, « picture clean », CHECK IN, TEXACO (c'est un indicatif, pas un terme de brevity).
« Mission complete » est de l'anglais courant, pas un terme de brevity.

### Valeurs DCS

| Valeur | Sourcée | Source |
|---|---|---|
| Batumi : piste 13/31, tour 260,000 (UHF) et 131,000 (VHF) | oui | pydcs |
| Incirlik : piste 05/23, tour 360,100 (UHF) | oui | pydcs |
| Ramat David : pistes 09/27, 11/29, 15/33 | oui | pydcs |
| Indicatifs Ninja (F-16C), Darkstar (AWACS), Texaco (ravitailleur) | oui | pydcs, wiki Hoggit |
| Noms radio « Batumi Tower », « Incirlik Tower », « Ramat David Tower » | non | déduits de la forme « <terrain> Tower » du wiki Hoggit |
| « Incirlik Approach » | non | DCS n'a pas de contrôleur d'approche sur ces terrains : demandé par le lot, valeur plausible |
| QNH, vents, codes transpondeur, caps, hangars, taxiway Alfa, positions bullseye | non | valeurs plausibles, inventées pour l'exercice |

## Audio

542 fichiers Kokoro générés en local (271 textes, deux voix) : tous en MP3 24 kHz, de 0,74 à 10,2 s.
Kokoro lisait « SA-six » comme un seul mot ; la correction de prononciation `SA-six` → `S A six` le fait épeler.

## Reconnaissance Whisper

Mesure du 2026-12-22 : chaque texte anglais du thème lu par Kokoro (voix en-US), transcrit par `WhisperTranscriber` du backend (`base.en`, int8), puis noté par `matchUtterance` du front, au seuil du niveau (A1 souple 0,6, A2 normal 0,75, B1 strict 0,9).

| Niveau | Textes | Validés aujourd'hui | Validés si les chiffres sont épelés |
|---|---|---|---|
| A1 | 75 | 64 | 74 |
| A2 | 91 | 73 | 89 |
| B1 | 105 | 86 | 101 |

La cause principale des échecs : Whisper écrit les nombres en chiffres groupés (« Ninja 11 », « QNH 1013 », « squawk 4215 », « runway 23 »).
La normalisation de l'app les lit comme un nombre (« eleven », « one thousand thirteen »), alors que la radio les dit chiffre par chiffre (« one one », « one zero one three »).
Exemples : « Roger, Ninja one one. » note 0,44 ; « Squawk four two one five, Ninja one one. » note 0,40.

Autres cas :

- « niner » passe (« 29 or 9 or 1 » pour « two niner niner one », 0,68 souple) ; « tree » passe (« Trier », 0,80).
- « fife » seul est entendu « Vice » (0,50) : échec.
- « QNH » est transcrit « Q&H » ; il passe dans une phrase, et grâce aux chiffres épelés.
- « Magnum » est toujours reconnu.
- « Batumi » devient « Bottom E » ou « Botomy », « Incirlik » devient « In Serlic » ; ces noms coûtent un mot par phrase, sans faire échouer la phrase en général.
- Mots isolés courts : « splash » (« It's Flash »), « number one » (« 1 »), « field in sight » (« field and site ») échouent.
- Avant la correction « SA-six », B1 validait 82 textes sur 105 (95 avec les chiffres épelés).

Proposition, à ne pas coder dans ce lot : quand le texte attendu contient des chiffres épelés, ajouter une alternative où chaque nombre entendu est épelé chiffre par chiffre (« 4215 » → « four two one five », « 1-1 » → « one one »), et traiter « Q&H » comme « QNH ».
Simulée sur ces enregistrements, elle fait passer A1 de 64 à 74 validés sur 75, A2 de 73 à 89 sur 91, B1 de 86 à 101 sur 105.
