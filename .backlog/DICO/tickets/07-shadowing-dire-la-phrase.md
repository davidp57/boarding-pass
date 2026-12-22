# BIZ-044 — Shadowing et activités bonus : dire la phrase

Status: ✅ done
Type: feature · P1
Files: `frontend/src/activities/` (`SentenceText.vue`, `SentenceCard.vue`, `SentenceMic.vue`, `bonus/`), `frontend/src/core/bonus/sprint.ts`, `frontend/src/core/state/computeState.ts`, `scripts/bench_sentences.py`

## What to build

BIZ-042 et BIZ-043 ont oublié le shadowing : il faisait encore dire l'expression seule.
Sur un iPhone, « as fragged » y était refusé après plusieurs essais.

1. Dans le shadowing, faire répéter la phrase d'exemple, mot appris obligatoire.
2. Chercher les autres exercices qui font dire un mot ou une expression seule, et les corriger.

## Ce que chaque exercice fait dire

| Exercice | Avant | Maintenant |
|---|---|---|
| Shadowing | le mot ou l'expression | la phrase d'exemple |
| Phrase la plus rapide | le mot ou l'expression | la phrase d'exemple |
| Mission canapé, révision au micro | l'expression | la phrase d'exemple |
| Dialogue à trous, scène jouée | la réplique entière | inchangé |
| Quête | la réplique choisie, entière | inchangé |
| Chaîne question-réponse, chat de jeu | une réponse libre, jugée par mots-clés | inchangé |

Partout, une expression qui est déjà une phrase entière se dit seule : c'est la règle `utterance` de l'activité Mots, sans copie.

## Choix

- **Shadowing** : la carte et le micro sont ceux de l'activité Mots.
  Les boutons qui lisent le mot seul n'y sont pas, car l'app lit déjà la phrase.
  « Passer cette phrase » est passé au-dessus de la carte : dans le pied du micro, il cachait la traduction des phrases longues.
  `shadowing_completed` garde son type et ses champs.
- **Records de vitesse** : une phrase est plus longue que l'expression, donc l'ancien record serait imbattable.
  `sprint_said` reçoit un champ facultatif, `sentence`, et la phrase a son propre record, qui part de zéro.
  Rien n'est effacé : les anciens records et leur XP restent, et l'écran Progrès montre chaque record avec le texte chronométré.
  Une expression qui se dit seule garde son record.
- **Mission canapé** : le principe ne change pas.
  La carte montre toujours les expressions, l'apprenant les place dans une vraie conversation, et le partenaire coche.
  Seule la révision au micro, avant l'activité, passe par la phrase d'exemple.

## Résultats

Part de textes justes refusés, en % (2026-12-22, `scripts/bench_sentences.py --deck themes`, avec `--alone` pour « avant »).
Chaque ligne porte sur les textes que l'exercice peut tirer.

| Exercice | Voix | Prises | Automatique, avant | après | Normale, avant | après |
|---|---|---|---|---|---|---|
| **Shadowing** | propre | 792 | 2,8 | **1,8** | 1,9 | **1,0** |
| **Shadowing** | accent français | 396 | 13,4 | **8,8** | 9,3 | **8,6** |
| Phrase la plus rapide | propre | 820 | 3,0 | 1,7 | 2,6 | 1,0 |
| Phrase la plus rapide | accent français | 410 | 13,2 | 8,8 | 10,2 | 8,5 |
| Mission canapé | propre | 364 | 2,5 | 0,5 | 2,5 | 0,3 |
| Mission canapé | accent français | 182 | 11,0 | 9,3 | 7,7 | 10,4 |

- **Ces voix sont synthétiques : elles ne prédisent pas ce que donnera une vraie voix.**
- « Automatique » est l'exigence par défaut de chaque niveau : souple en débutant, normale en intermédiaire, stricte en avancé.
- « as fragged » : seul, la voix modèle UK s'écrit « As for Agda » ; dans sa phrase, il passe avec les trois voix.
- Le gain est plus petit que pour les mots seuls : une expression a déjà deux ou trois mots.
  Sur tous les mots des thèmes, avec l'accent, le refus passe de 17,6 à 8,3 en automatique.
- **Mission canapé, accent, exigence normale** : le refus monte, de 14 à 19 prises sur 182.
  L'échantillon est petit, et les trois autres mesures baissent.
- La phrase a son mot obligatoire, l'expression seule n'en avait pas : la phrase est jugée plus sévèrement.

**Passage lent** : la phrase la plus longue (75 caractères) dure 6,4 s en vitesse lente, contre 4,5 s en normale.
La moitié des phrases durent moins de 3,4 s ; l'expression seule durait 1,8 s.

**Vérifié à l'écran**, sans aucun son, en 375 × 667, en clair et en sombre, sur les phrases les plus longues.
Le micro reste visible sans défiler, avec toute la carte au shadowing, et la phrase et le chrono en vitesse.
Après un échec, le message peut cacher la traduction, au bas d'une carte très longue, comme dans l'activité Mots.

## À décider par David

- **Répliques courtes des dialogues.**
  Une réplique est un seul mot : « Run! », dans la scène du supermarché de « Survie zombie ».
  Quelques autres ont deux ou trois mots (« Is it far? »).
  Elles font partie d'une conversation, et « Je l'ai dit » apparaît après deux échecs.
  Recommandation : ne rien changer tant que l'usage ne montre pas de gêne.

**Reste à faire, par une personne** : essayer sur l'iPhone, avec une vraie voix.

## Acceptance criteria

- [x] Les trois passages du shadowing portent sur la phrase d'exemple, avec le code de l'activité Mots.
- [x] Le mot appris est obligatoire, à l'exigence du niveau.
- [x] `shadowing_completed` inchangé ; anciens records de vitesse et XP gardés.
- [x] Chaque exercice est passé en revue, et le reste signalé.
- [x] Taux de refus mesuré avant et après, au propre et avec un accent français.
- [x] Micro visible sans défiler en 375 × 667, en clair et en sombre.
- [x] Doc mise à jour (`docs/architecture.md`, `docs/design-system.md`, `CLAUDE.md`).
