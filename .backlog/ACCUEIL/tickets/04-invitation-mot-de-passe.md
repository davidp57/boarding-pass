# BIZ-048 — Lien d'invitation et mots de passe, sans mauvaise surprise

Status: ⬜ ready
Type: feature · P2
Files: `backend/api/auth.py`, `backend/schemas/auth.py`, `frontend/src/views/auth/`, `frontend/src/components/ui/TextField.vue`, `frontend/src/services/api/`, `tests/test_auth.py`, `docs/api.md`

## Pourquoi

Constaté le 2026-12-27.

- Un lien d'invitation n'est vérifié qu'à l'envoi du formulaire : un lien expiré laisse choisir un identifiant et taper deux fois un mot de passe pour rien.
  Même chose pour un lien de réinitialisation.
- Ouvrir un lien d'invitation avec une session déjà ouverte affiche le formulaire sans rien dire ; l'inscription remplace la session.
- Aucun champ de mot de passe ne permet d'afficher ce qu'on tape.
- L'écran de connexion ne dit rien du mot de passe oublié.

## What to build

- **Serveur** : deux routes de lecture, `GET /api/auth/invitations/{token}` et `GET /api/auth/reset-links/{token}`.
  Elles répondent 204 si le lien est utilisable, 404 sinon, sans rien dire de plus (ni compte, ni date).
  Elles ne consomment pas le lien.
- **Inscription et réinitialisation** : à l'ouverture, l'écran vérifie le lien.
  Lien inutilisable : un message clair à la place du formulaire (« Ce lien a expiré ou a déjà servi. Demande-en un autre à la personne qui gère l'app. »).
  Serveur injoignable : le formulaire s'affiche, comme aujourd'hui.
- **Session déjà ouverte** sur un lien d'invitation : un avertissement (« Tu es connecté en tant que X. Créer un autre compte ? ») avec deux boutons, continuer ou revenir à l'accueil.
- **Afficher le mot de passe** : un bouton à icône dans `TextField`, avec son libellé pour les lecteurs d'écran.
  L'inscription et la réinitialisation n'ont alors plus qu'un champ de mot de passe.
- **Connexion** : une ligne « Mot de passe oublié ? Demande un lien à la personne qui gère l'app. ».

## Acceptance criteria

- [ ] Tests du serveur : lien valide 204, lien expiré, déjà utilisé ou inconnu 404 ; un lien vérifié dix fois reste utilisable.
- [ ] Les deux routes répondent en temps comparable pour un lien inconnu et un lien expiré (même chemin de code).
- [ ] Parcours Playwright : un lien expiré affiche le message, pas le formulaire.
- [ ] Le bouton « afficher » garde le focus dans le champ et annonce son état.
- [ ] Vérifié au format mobile (375 × 667), en clair et en sombre.
- [ ] Doc à jour : `docs/api.md`.
