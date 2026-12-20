# BIZ-007 — Accueil, Thèmes, Progrès et récompenses réelles

Status: ⬜ ready
Type: feature · P1
Files: `frontend/src/screens/`

## What to build

- **Accueil** (carte d'embarquement) : niveau et titre, barre d'XP, série et joker, missions du jour, bouton « Lancer une séance de 10 minutes ».
- **Thèmes** : destinations du catalogue filtrées par niveau ; activer ou désactiver ; dans un thème, accès direct à chaque activité.
- **Progrès** : passeport de tampons (badges), mots par boîte Leitner, calendrier de série, export JSON de la progression.
- **Récompenses réelles** : liste par profil (libellé, seuil d'XP), éditable dans les réglages ; une récompense atteinte s'affiche débloquée et se réclame (`reward_claimed`).

## Acceptance criteria

- [ ] Après un rechargement ou sur un autre appareil, tout l'affichage est identique.
- [ ] Une récompense passe à « débloquée » au moment où le seuil est franchi, avec une animation.
