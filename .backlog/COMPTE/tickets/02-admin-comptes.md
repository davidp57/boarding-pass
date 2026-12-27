# BIZ-050 — Écran « Comptes » de l'admin : invitations, activité, désactivation, suppression

Status: ⬜ ready
Type: feature · P2
Files: `backend/api/admin.py`, `backend/api/deps.py`, `backend/models/user.py`, `backend/alembic/versions/`, `backend/schemas/auth.py`, `frontend/src/views/AdminView.vue`, `tests/test_admin.py`, `docs/api.md`

## Pourquoi

L'écran « Comptes » montre la liste des comptes, un bouton « Créer un lien d'invitation » et un bouton « Réinitialiser » par compte.

- Une invitation créée ne se revoit plus : impossible de savoir lesquelles sont en cours, ni d'en retirer une envoyée par erreur.
- Rien ne dit si un compte sert encore.
- Un compte compromis ou indésirable ne peut être ni désactivé ni supprimé.
- « Réinitialiser » ne dit pas ce qu'il réinitialise : on peut craindre pour la progression.

## What to build

- **Invitations en cours** : `GET /api/admin/invitations` liste celles qui ne sont ni utilisées ni expirées (date de création, expiration, rôle).
  Le jeton en clair n'est jamais relu : seule son empreinte est stockée.
  `DELETE /api/admin/invitations/{id}` en retire une.
- **Dernière activité** : la liste des comptes porte la date du dernier événement reçu (`max(received_at)`), ou « jamais ».
- **Désactiver, réactiver** : une colonne `disabled_at` sur `users`.
  Un compte désactivé ne peut plus se connecter, et `get_current_user` refuse ses sessions (401).
  Ses données restent.
- **Supprimer** : `DELETE /api/admin/users/{id}`, avec une confirmation qui demande de retaper l'identifiant du compte.
- **Le dernier admin** ne peut être ni désactivé ni supprimé (409).
- **Libellé** : « Réinitialiser » devient « Lien de mot de passe ».

## Acceptance criteria

- [ ] Une invitation retirée ne permet plus de s'inscrire (400, même message qu'une invitation expirée).
- [ ] Un compte désactivé : connexion refusée avec le même message qu'un mauvais mot de passe, sessions ouvertes refusées.
- [ ] Un compte réactivé se connecte de nouveau, sa progression intacte.
- [ ] Suppression : mêmes contrôles que BIZ-049.
- [ ] Les routes répondent 403 à un compte non admin.
- [ ] Migration testée dans les deux sens.
- [ ] Vérifié au format mobile (375 × 667), en clair et en sombre.
- [ ] Doc à jour : `docs/api.md`.
