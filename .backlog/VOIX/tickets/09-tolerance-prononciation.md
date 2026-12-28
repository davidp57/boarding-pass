# BIZ-021 — Tolérance de prononciation selon le niveau

Status: ✅ done — validé sur iPhone le 2026-12-21
Type: feature · P0
Files: `frontend/src/core/match.ts`, `frontend/src/core/phonetic.ts`, `frontend/src/core/bonus/choice.ts`, `frontend/src/core/bonus/keywords.ts`, `frontend/src/components/voice/MicButton.vue`, `frontend/src/views/SettingsView.vue`, `backend/models/profile.py`, `backend/schemas/profile.py`, `backend/alembic/versions/`, `docs/architecture.md`, `docs/api.md`

## Pourquoi

Un mot seul doit être reconnu exactement, et une phrase demande 70 % de mots exacts.
Whisper transcrit la prononciation réelle (« walkout » pour « workout ») : c'est utile, mais trop strict pour un débutant.
Il ne sera jamais parfait, et il risque de se décourager.

## What to build

- Un score de proximité par mot, dans `core/match.ts` : le maximum d'une similarité de lettres (Levenshtein normalisée) et d'une similarité phonétique (Double Metaphone).
- Mots attendus et entendus alignés par plus longue sous-séquence commune, étendue aux mots proches.
  Le score d'une phrase est la moyenne des scores des mots attendus ; un mot manquant vaut 0 ; les mots en trop pénalisent peu.
- Un seuil selon le niveau, réglable dans Réglages : « Exigence de prononciation : automatique / souple / normale / stricte ».
  Automatique : débutant → souple, intermédiaire → normale, avancé → stricte.
- Une réponse acceptée mais imparfaite montre « Validé ! J'ai entendu : *walkout* », mots écorchés mis en valeur.
- Les juges (comparateur, roue de choix, mots-clés) passent par ce score et ce seuil.
  « Je l'ai dit », l'XP et le Leitner ne changent pas de règle.

## Acceptance criteria

- [x] Paires calibrées dans les tests : « workout »/« walkout » et « lock out » (souple oui, stricte non), « please »/« police » (non partout), « hello »/« yellow », « gym »/« jim » (oui partout), phrases des thèmes avec un ou deux mots écorchés.
- [x] Réglage enregistré dans le profil (migration Alembic), automatique par défaut.
- [x] « Validé ! J'ai entendu » sur une réponse acceptée imparfaite ; « J'ai entendu » sur une réponse refusée.
- [x] Doc à jour : « Vérification vocale », API du profil.
