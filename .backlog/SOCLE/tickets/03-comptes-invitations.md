# TEC-001 — Comptes sur invitation et session longue

Status: ✅ done
Type: feature · P1
Files: `backend/models/`, `backend/api/auth.py`, `backend/api/admin.py`, `backend/services/auth.py`, `alembic/versions/`, `tests/`

## What to build

- Modèles `User` (identifiant unique, hash de mot de passe, rôle `admin` ou `learner`, date de création) et `Invitation` / `ResetLink` (jeton aléatoire haché en base, expiration, usage unique).
- Premier admin créé au démarrage depuis les variables d'environnement si aucun utilisateur n'existe.
- `POST /api/admin/invitations` : crée un lien d'invitation (7 jours).
- `POST /api/auth/register` : consomme une invitation, crée le compte.
- `POST /api/auth/login` et `POST /api/auth/logout`.
- Session : JWT signé (`PyJWT`) dans un cookie httpOnly, `Secure`, `SameSite=Lax` ; durée 90 jours, renouvelée à chaque requête quand il reste moins de 60 jours.
- `POST /api/admin/users/{id}/reset-link` : lien de réinitialisation (24 h, usage unique).
- Mot de passe haché en bcrypt ou argon2 ; limitation du nombre de tentatives de connexion.
- Page admin minimale côté front (TEC-004) : liste des comptes, créer une invitation, créer un lien de réinitialisation.
  Ce ticket livre l'API (`GET /api/admin/users` en plus) ; les écrans viennent avec TEC-004. Voir [docs/api.md](../../../docs/api.md).

## Acceptance criteria

- [x] Inscription impossible sans invitation valide ; une invitation ne sert qu'une fois.
- [x] Une session expirée ou un cookie altéré renvoie 401.
- [x] Un lien de réinitialisation consommé ou expiré est refusé.
- [x] Les routes admin refusent un compte `learner` (403).
