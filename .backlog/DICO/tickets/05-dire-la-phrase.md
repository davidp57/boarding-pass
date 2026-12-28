# BIZ-042 — Dire la phrase d'exemple, avec le mot appris obligatoire

Status: ✅ done
Type: feature · P1
Files: `frontend/src/core/match.ts`, `frontend/src/core/dictionary.ts`, `frontend/src/activities/WordCards.vue`, `frontend/src/components/voice/MicButton.vue`, `backend/content/vocabulary.py`, `content/vocabulary.json`, `scripts/build_vocabulary.py`, `scripts/bench_sentences.py`

## What to build

L'exercice « Dictionnaire » faisait dire un mot seul.
La reconnaissance s'y trompe, et un mot seul pousse à exagérer les syllabes.
Faire dire la phrase d'exemple, et y exiger le mot appris.

## Résultats

La méthode est dans [`docs/architecture.md`](../../../docs/architecture.md#mot-obligatoire).

Mesures du 2026-12-22, avec `scripts/bench_sentences.py`, sur la part de mots gardée hors des réglages (493 mots), en % :

| Voix | Exigence | Phrase juste refusée, sans mot obligatoire | avec | Mot faux accepté, sans mot obligatoire | avec |
|---|---|---|---|---|---|
| Propre | souple | 0,1 | 2,3 | 98,7 | 28,3 |
| Propre | **normale** | **0,3** | **2,4** | **92,2** | **28,3** |
| Propre | stricte | 1,9 | 3,3 | 75,9 | 27,8 |
| Bruit et bande du téléphone | souple | 4,7 | 14,3 | 86,1 | 38,0 |
| Bruit et bande du téléphone | **normale** | **11,4** | **17,5** | **69,1** | **37,2** |
| Bruit et bande du téléphone | stricte | 16,9 | 20,9 | 53,5 | 34,8 |
| Accent français | souple | 0,8 | 6,5 | 95,7 | 41,7 |
| Accent français | **normale** | **2,6** | **7,3** | **83,9** | **41,3** |
| Accent français | stricte | 6,7 | 9,5 | 63,0 | 39,6 |

« Phrase juste refusée » porte sur 986 prises (493 avec l'accent), « mot faux accepté » sur 460 (230 avec l'accent).

- **Ces voix sont synthétiques : elles ne prédisent pas ce que donnera un vrai francophone.**
  Le lot précédent avait de bons chiffres et n'a pas aidé David.
- Le mot obligatoire fait passer les mots faux acceptés de 92 % à 28 % (voix propre, exigence normale), pour 2 points de phrases justes refusées en plus.
- Limite : Whisper corrige le mot d'après la phrase (« I sink » s'écrit « I think »).
  41 % des pièges d'un francophone passent ainsi, et le comparateur ne peut pas les voir.
- Quelques écritures ont été ajoutées après la mesure (détail dans la doc) : le refus passe alors de 2,4 à 1,7 %.
  Le tableau garde les chiffres d'avant.

**Livré**

- La carte montre d'un coup le mot, sa traduction, la phrase et sa traduction ; le mot est mis en valeur dans la phrase.
- Le mot et la phrase s'écoutent à vitesse normale et lente.
- Sans le mot appris, la phrase est refusée, et le message dit ce qui a été entendu à la place.
- Chaque mot du dictionnaire a sa place dans sa phrase : 119 mots portent une `form`, 302 des `homophones`.
  **Aucune phrase n'a été réécrite** : l'index audio ne change pas.
- Le jugement du mot isolé est retiré : paramètre `word` de l'API, `word_asr.py`, liste des voisins, scripts, tests et étape de CI.
- Le journal et les révisions ne changent pas : mêmes identifiants, mêmes événements.

**Ce que font les thèmes** (non modifiés)

- L'activité Mots et le quiz d'écoute font dire le mot ou l'expression seuls, pas une phrase d'exemple.
- Les 637 mots et expressions des 13 thèmes ont tous une phrase d'exemple, avec son audio dans les deux accents (7 mots en médiane, 15 au plus).
- 148 d'entre eux n'y figurent pas tels quels, ou pas une seule fois (« to grind », « I like… », « call someone's bluff ») : 29 en débutant, 40 en intermédiaire, 79 en avancé.
- Le même changement demande donc : `form` et `homophones` au schéma des thèmes, environ 148 formes à écrire, quelques phrases à revoir pour les expressions à trous, puis `say="sentence"`.
  Les phrases avancées sont plus longues : la carte est à revérifier en 375 × 667.

**À décider par David**

- Accepter ou non que la reconnaissance corrige certains mots faux d'après la phrase.
  On ne peut pas l'éviter avec ce comparateur ; recommandation : l'accepter, car l'exercice vise à faire dire des phrases.
- Étendre ou non la phrase aux thèmes, après un essai de quelques jours sur le Dictionnaire.

**Reste à faire, par une personne**

- Essayer sur l'iPhone : ni la mise en page ni la reconnaissance n'ont été vérifiées sur un vrai téléphone, avec une vraie voix.

## Acceptance criteria

- [x] Phrase jugée par le comparateur existant, avec l'exigence de prononciation choisie.
- [x] Mot appris obligatoire ; homophones acceptés ; message avec ce qui a été entendu à la place.
- [x] Un test échoue si un des 1 000 mots n'est pas repéré dans sa phrase.
- [x] Banc reproductible, avec le vrai comparateur de l'app, et une part de mots gardée hors des réglages.
- [x] Journal et révisions inchangés, exercices des thèmes inchangés.
- [x] Boutons et micro visibles sans défiler en 375 × 667, en clair et en sombre, vérifié sans aucun son.
- [x] Doc mise à jour (`docs/architecture.md`, `docs/api.md`, `docs/design-system.md`, `README.md`, `CLAUDE.md`).
