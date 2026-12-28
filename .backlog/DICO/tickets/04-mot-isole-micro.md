# BIZ-041 — Reconnaissance d'un mot isolé, et comparaison des réglages du micro

Status: ✅ done
Type: feature · P1
Files: `backend/services/word_asr.py`, `backend/services/asr.py`, `backend/api/asr.py`, `backend/content/word_neighbors.json`, `frontend/src/core/word.ts`, `frontend/src/components/diag/`, `scripts/bench_words.py`, `scripts/word_neighbors.py`

> **Jugement du mot isolé remplacé par [BIZ-042](05-dire-la-phrase.md)** (2026-12-22).
> Après essai sur son iPhone, David ne l'a pas trouvé meilleur : « delay » est entendu « dealing ».
> Un mot seul pousse aussi à exagérer les syllabes, et on n'apprend pas la langue ainsi.
> L'exercice fait maintenant dire la phrase d'exemple ; le code, les scripts et les tests de ce jugement sont retirés.
> La comparaison des réglages du micro, sur `/diag-micro`, reste.
> Leçon : le banc à voix de synthèse compare deux méthodes, il ne prédit pas ce que vivra un vrai francophone.

## What to build

Dans l'exercice « Dictionnaire », un mot juste est trop souvent refusé, et un piège (« ship » pour « sheep ») trop souvent accepté.
Mesurer d'abord ces deux taux, puis juger le mot autrement, sans accepter plus de mots faux.
Préparer aussi, sur `/diag-micro`, de quoi choisir le réglage du micro de l'iPhone à l'oreille.

## Résultats

Le détail de la méthode était dans `docs/architecture.md`, section « Mot isolé » (dernière version : commit `9616f18`).

Mesures du 2026-12-22, avec `scripts/bench_words.py`, sur la part de mots qui n'a servi à aucun réglage, en % :

| Voix | Exigence | Juste refusé, avant | après | Faux accepté, avant | après |
|---|---|---|---|---|---|
| Propre | souple | 6,5 | 6,0 | 44,3 | 11,4 |
| Propre | **normale** | **16,5** | **9,5** | **23,2** | **5,0** |
| Propre | stricte | 20,0 | 15,0 | 10,4 | 1,1 |
| Bruit et bande du téléphone | souple | 55,0 | 45,5 | 14,3 | 10,0 |
| Bruit et bande du téléphone | **normale** | **63,5** | **55,5** | **5,0** | **4,6** |
| Bruit et bande du téléphone | stricte | 67,0 | 63,5 | 2,5 | 1,8 |
| Accent français | souple | 26,0 | 13,0 | 35,0 | 19,3 |
| Accent français | **normale** | **34,0** | **24,0** | **20,0** | **7,9** |
| Accent français | stricte | 36,0 | 34,0 | 8,6 | 6,4 |

« Juste refusé » porte sur 200 prises (100 avec l'accent), « faux accepté » sur 280 (140 avec l'accent).
Les mots faux sont pour moitié des pièges d'un francophone, puis des mots voisins, des mots sans rapport, des expressions et du bruit seul.

**Livré**

- Le serveur compare le mot attendu à ses voisins par le son, avec un droit de veto de la transcription libre.
- `/diag-micro` compare cinq prises de la même phrase, avec et sans traitement du son.

**Écarté**

- Silence ajouté seul : il gagne peu avec le comparateur actuel, et accepte plus de mots faux avec du bruit.
  Les autres exercices restent donc comme ils sont.
- Modèle `small.en` : 715 Mo au pic, pour 512 Mo permis, et environ trois fois la durée de `base.en`.
- « Dire la phrase d'exemple » à la place du mot : non essayé, la décision revient à David (fait depuis, BIZ-042).

**Reste à faire, par une personne**

- Essayer `/diag-micro` sur l'iPhone, puis choisir le réglage du micro.
  Le réglage de l'app n'a pas changé.
- Confirmer les taux avec de vraies voix : le banc n'emploie que des voix de synthèse.

## Acceptance criteria

- [x] Banc reproductible, avec le vrai comparateur de l'app, et une part de mots gardée hors des réglages.
- [x] Moins de mots justes refusés, sans plus de mots faux acceptés au total (réserve : 2 expressions sur 30 au plus, contre 0).
- [x] Réponse en moins de 2 s sur deux cœurs, sous 512 Mo (vérifié par la CI).
- [x] Mot reçu du client validé, limites et file d'attente de la route conservées.
- [x] Prises comparables et réécoutables sur `/diag-micro`, avec réglages appliqués, durée, format, débit et texte.
- [x] Vérifié au format mobile, en clair et en sombre, sans aucun son.
- [x] Doc mise à jour (`docs/architecture.md`, `docs/api.md`, `docs/design-system.md`, `README.md`).
