# BIZ-037 — Reconnaître les nombres dits chiffre par chiffre

Status: ✅ done
Type: feature · P1
Files: `frontend/src/core/radio.ts`, `frontend/src/core/match.ts`, `frontend/src/core/numbers.ts`, `docs/architecture.md`

## What to build

À la radio, « Ninja one one » et « QNH one zero one three » se disent chiffre par chiffre.
Whisper écrit « Ninja 11 » et « Q&H 1013 », que l'app lisait « eleven » et « one thousand thirteen » : des phrases bien dites étaient refusées (mesure du ticket 01).
Le comparateur essaie une seconde lecture, où les nombres entendus sont épelés, et garde le meilleur des deux scores.

## Acceptance criteria

- [x] Indicatifs, pistes, QNH, transpondeur, zéros en tête, fréquences (« 118.7 », « decimal », « point ») et nombres collés (« Ninja11 », « 1-1 ») sont reconnus.
- [x] « tree », « fife », « niner » valent « three », « five », « nine » dans un nombre épelé.
- [x] « Q&H » se lit QNH.
- [x] La seconde lecture ne valide jamais un mauvais nombre (« runway 13 » pour « runway 31 »).
- [x] Les nombres ordinaires (prix, heures, âges) gardent leur score, hors « 50,000 » (voir plus bas).
- [x] Mesure avant et après sur les 271 textes du thème et sur d'autres thèmes.

## Décisions

- **La seconde lecture ne sert que si l'attendu épelle au moins deux chiffres de suite.**
  Partout, elle n'apporterait rien : hors du thème pilote, une seule phrase épelle des chiffres (« One, two, three… I win! »).
  Elle ferait en revanche courir un risque aux thèmes ordinaires, où « eleven » doit rester « eleven ».
- **Tous les nombres doivent concorder, sinon la seconde lecture est écartée tout entière.**
  Corriger seulement l'indicatif aurait suffi à faire passer « Ninja 11, runway 13 » pour « runway three one » : le reste de la phrase aurait compensé la piste fausse.
- **« Q&H » et « 4,000 » se corrigent dans la seconde lecture, dans toutes les phrases.**
  L'app lisait « 4,000 » « four zero ».
  Placées dans la lecture ordinaire, ces deux corrections faisaient accepter des altitudes fausses ; sous la condition des nombres justes, non.
  Hors du thème pilote, le changement se voit sur les milliers : « About fifty thousand. Is that enough for a good upgrade? » entendu avec « 50,000 » passe de 0,86 à 1.
- **Seuls de vrais homophones valent un nombre** (« to », « too », « for », « won », « ate », « oh »).
  Une première version acceptait tout mot assez ressemblant : la revue de la PR y a fait passer « night miles » pour « eight miles ».
  Elle a aussi montré que les ordinaux, « million » et les zéros en tête (« 010 ») échappaient au contrôle ; ils comptent maintenant.

## Mesure

Même méthode que le ticket 01 : textes lus par Kokoro, transcrits par `WhisperTranscriber` (`base.en`, int8), notés par `matchUtterance` au seuil du niveau.
Les transcriptions en-US sont identiques à celles du ticket 01.
La voix en-GB n'avait pas été mesurée : elle sert de contrôle.

### Thème pilote (271 textes)

| Niveau | Textes | en-US avant | en-US après | en-GB avant | en-GB après |
|---|---|---|---|---|---|
| A1 | 75 | 64 | 74 | 64 | 70 |
| A2 | 91 | 73 | 89 | 74 | 89 |
| B1 | 105 | 86 | 104 | 90 | 99 |
| Total | 271 | 223 | 267 | 228 | 258 |

Aucun texte n'a perdu de points.

### Autres thèmes (en-US)

Les 326 textes qui contiennent un nombre, et 100 textes tirés au hasard parmi les autres, notés aux trois exigences.

| Textes | Exigence | Validés avant | Validés après |
|---|---|---|---|
| 326 avec un nombre | souple | 326 | 326 |
| | normale | 325 | 325 |
| | stricte | 312 | 316 |
| 100 sans nombre | souple | 100 | 100 |
| | normale | 100 | 100 |
| | stricte | 99 | 99 |

Quatre scores changent, tous à la hausse, tous sur des milliers écrits avec une virgule (« 50,000 », « 20,001 » pour « twenty thousand won »).

### Mauvais nombres

Essai inverse : l'enregistrement reste, et on fausse un nombre de la phrase attendue (chiffre remplacé, ajouté, retiré, ou deux chiffres échangés), soit 33 400 paires sur les deux voix.
S'y ajoutent environ 4 000 paires où c'est l'entendu qui est faussé, par un nombre, un ordinal, un multiplicateur ou un homophone en trop.
La seconde lecture ne relève le score d'aucune paire dont les chiffres diffèrent.
Elle le relève quand les chiffres sont les mêmes, groupés autrement (« thirty six zero » et « 360 ») : l'écrit ne permet pas de les distinguer.

## Textes encore refusés

En en-US, quatre textes, tous courts :

| Attendu | Entendu | Score | Pourquoi ne pas le corriger |
|---|---|---|---|
| fife | Vice. | 0,50 | « Vice » est un autre mot ; l'accepter demanderait une exception |
| number one | 1. | 0,50 | l'app ne sait pas si « number » a été dit |
| field in sight | field and site. | 0,57 | deux mots sur trois écorchés ; passe dans une phrase |
| splash | It's Flash. | 0,48 | « flash » est un autre mot |

En en-GB, treize textes :

- des mots seuls, mal transcrits : « affirm » (« If so »), « Alfa » (« And I'll see »), « group » (« Great »), « as fragged » (« as for Agda »), « niner » (« It's neither »), « bingo » (« to Bingo »), « splash » (« the splash ») ;
- des chiffres mal transcrits, donc refusés à raison : « Ninja-1011 » pour « Ninja one one », « 29 and 901 » pour « two niner niner one », « Ninja 1-1-1-1 » pour « Ninja one one, number one » ;
- des mots inventés : « Ninja Wanwan's weird joker », « But you meet our Ninja 11 », « We took off from a ».

## Limites connues

- « Ninja eleven » passe pour « Ninja one one » : Whisper écrit « Ninja 11 » dans les deux cas.
- La lecture ordinaire, inchangée, accepte déjà un chiffre faux dans une phrase longue, où il ne pèse qu'un mot.
  « Ninja 1-1, runway 31, cleared for takeoff. » vaut 0,86 pour « Ninja one one, runway one three, cleared for take-off. ».
  Avec un seul chiffre de l'attendu changé, au seuil du niveau : 566 essais sur 1 071 acceptés en A1, 713 sur 1 629 en A2, 98 sur 1 161 en B1, avant comme après ce ticket.
  Exiger des nombres justes partout serait un autre changement, qui toucherait tous les thèmes.
