# TEC-026 — « hospital » prononcé « vospital »

Status: ✅ done
Type: fix · P2
Files: `content/vocabulary.json`, `backend/content/speech.py`, `backend/content/vocabulary.py`, `docs/architecture.md`

## Pourquoi

Dans le dictionnaire, la voix de l'app dit « vospital » pour « hospital ».
Le défaut est sur le mot seul (haut-parleur à côté du mot) ; la phrase n'est pas en cause.
La voix en cause (accent) n'est pas connue.

## What to build

- Mesurer le mot seul avec chaque voix de l'app, et corriger les fichiers fautifs par le mécanisme de prononciation déjà en place.
- Passer au même contrôle les autres mots dits seuls qui commencent par un « h » prononcé, dictionnaire et thèmes.
- Ne refaire que les fichiers corrigés : le cache audio de l'image reste valable pour les autres.

## Acceptance criteria

- [x] Le ticket porte le relevé avant et après, voix par voix.
- [x] L'index audio est à jour, et le nombre de fichiers à refaire est noté ici.
- [x] L'écoute par le mainteneur est notée comme reste à faire.

## Relevé

Mesuré le 2026-12-28, sans rien écouter, sur les 84 mots et expressions dits seuls qui commencent par un « h » prononcé (dictionnaire et thèmes), avec les deux voix de l'app.

Trois juges :

- le voisement du début du mot (de 0 à 1 : un « h » souffle, un « v » vibre ; « visit » donne 0,86) ;
- Whisper, le modèle du serveur (`base.en`) ;
- un modèle qui transcrit les sons, sans deviner les mots (`wav2vec2-lv-60-espeak-cv-ft`).

| Mot | Voix | Avant : sons entendus | Avant : Whisper | Après : sons entendus | Après : Whisper |
|---|---|---|---|---|---|
| hospital | britannique | `ɐ v ɔ s p ɪ t ə l` | « A hospital. » | `h ɔ s p ɪ t ə l` | « hospital » |
| hospital | américaine | `h ɑː s p ɪ ɾ əl` | « hospital » | `h ɑː s p ɪ ɾ əl` | « hospital » |
| hubby | britannique | `h a s a b iː` | « That's a beat. » | `h ɑ b i` | « hubby » |
| hubby | américaine | `a f a b i` | « As I be. » | `h ɑ b i` | « hubby » |
| hoover | britannique | `t uː v ɛ` | « Tuva » | `h yː v ɛ` | « Hoover. » |
| hoover | américaine | `t uː v ɚ` | « Hoover » | `k uː v ɚ` | « Hoover. » |
| hero | britannique | `th i ɹ oʊ` | « Tiero » | `t iː ɹ oʊ` | « Hero. » |
| hero | américaine | `t iː ɹ oʊ` | « hero » | `h iː ɹ oʊ` | « Hero. » |

- **La voix en cause est la britannique** (`bf_emma`) : son « hospital » commence bien par un « v » (voisement 0,86).
  C'est le seul des 84 où un « v » s'entend.
- **Correction** : la voix lit le mot entre guillemets, ce qui rend le « h ».
  Le dictionnaire reçoit pour cela le champ `speechFixes` des thèmes, limité au mot dit seul.
- **Fichiers à refaire : 8 sur 12 248** (quatre mots, deux voix) ; aucune phrase ne change.
- **« hoover » américain et « hero » britannique** gagnent moins : Whisper les reconnaît, le modèle des sons hésite encore sur leur première consonne.

## Reste à faire

- [ ] Écoute par le mainteneur de « hospital », « hubby », « hoover » et « hero », avec les deux voix (`/ecoute`, ou le dictionnaire).
- « habit » et « hair » (voix britannique) sont mal reconnus par Whisper dits seuls, sans « v ».
  Aucun des textes de rechange essayés ne les améliore nettement : ils ne changent pas.
- « heal » (thème, voix américaine) est entendu « Peel ».
  Une correction de thème vaudrait aussi pour ses phrases, qui vont bien : il ne change pas.
