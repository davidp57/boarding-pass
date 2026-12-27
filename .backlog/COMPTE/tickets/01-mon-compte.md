# BIZ-049 — Mon compte : mot de passe, autres appareils, suppression

Status: ⬜ ready
Type: feature · P1
Files: `backend/api/auth.py`, `backend/schemas/auth.py`, `backend/services/auth.py`, `frontend/src/views/SettingsView.vue`, `frontend/src/stores/auth.ts`, `frontend/src/services/api/`, `frontend/src/services/sync/`, `tests/test_auth.py`, `docs/api.md`

## Pourquoi

Aujourd'hui, changer de mot de passe demande un lien à l'admin.
Vérifié le 2026-12-27 : la déconnexion efface le cookie de l'appareil, mais le même cookie, copié avant, reste valable 90 jours.
Un téléphone perdu ou prêté garde donc l'accès.
Rien ne permet à l'apprenant d'effacer ses données (droit à l'effacement du RGPD).

## What to build

Une section « Mon compte » dans les réglages, avec trois actions.

- **Changer mon mot de passe** : mot de passe actuel, puis le nouveau.
  `POST /api/auth/password` vérifie l'actuel, compte les échecs comme la connexion, augmente `session_version`, et rend un cookie neuf à cet appareil.
  Les autres appareils sont donc déconnectés ; l'écran le dit avant de valider.
- **Déconnecter mes autres appareils** : `POST /api/auth/logout-others` augmente `session_version` et rend un cookie neuf à cet appareil.
- **Supprimer mon compte** : une feuille de confirmation qui dit ce qui disparaît, propose d'abord l'export de la progression (il existe dans Progrès), puis demande le mot de passe.
  `DELETE /api/auth/me` efface le compte ; le profil, les événements et les liens de réinitialisation partent avec lui, par les `ON DELETE CASCADE` déjà en place.
  Les invitations qu'il a créées ou utilisées restent, sans son nom (`SET NULL`).
  Vérifier que SQLite applique bien les clés étrangères sur la connexion (`PRAGMA foreign_keys`).
  Le front supprime ensuite la base locale du compte et ses clés de `localStorage`.
- La déconnexion simple ne change pas : elle ne ferme que cet appareil.

## Acceptance criteria

- [ ] Changer de mot de passe : l'ancien cookie d'un autre appareil répond 401, celui de l'appareil courant marche.
- [ ] Mauvais mot de passe actuel : 401, compté par le limiteur ; six essais de suite donnent 429.
- [ ] « Déconnecter mes autres appareils » : même contrôle sur les cookies.
- [ ] Suppression : le compte, son profil, ses événements et ses liens de réinitialisation ont disparu de la base ; l'identifiant redevient libre.
- [ ] Un admin seul ne peut pas supprimer son compte : 409, et un message clair.
- [ ] Après la suppression, aucune base IndexedDB ni clé `localStorage` du compte ne reste sur l'appareil.
- [ ] Vérifié au format mobile (375 × 667), en clair et en sombre.
- [ ] Doc à jour : `docs/api.md`.
