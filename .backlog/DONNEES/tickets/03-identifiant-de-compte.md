# TEC-019 — Un identifiant aléatoire par compte, pour nommer la base locale

Status: ✅ done
Type: feature · P1
Files: `backend/models/user.py`, `backend/alembic/versions/`, `backend/schemas/auth.py`, `frontend/src/services/sync/db.ts`, `frontend/src/services/sync/queue.ts`, `frontend/src/stores/auth.ts`, `frontend/src/components/progress/rewardReveal.ts`, `docs/architecture.md`, `docs/api.md`

## Pourquoi

Observé le 2026-12-27 : un compte neuf, sur un serveur neuf, a affiché « niveau 4, 313 XP ».
Le navigateur gardait la base IndexedDB `boarding-pass-user-1` d'un autre serveur local.
L'app l'a ouverte parce que le nouveau compte portait aussi le numéro 1.
Le serveur, lui, n'avait aucun événement pour ce compte.

En production, le même défaut apparaît dans deux cas.

- La base du serveur est recréée ou restaurée, et les numéros de compte ne correspondent plus.
- Un compte est supprimé (lot COMPTE) : la table `users` n'est pas en `AUTOINCREMENT`, donc SQLite peut redonner le numéro du dernier compte supprimé.

## What to build

- **Serveur** : une colonne `public_id` sur `users`, un UUID v4 créé à l'inscription, unique.
  La migration en donne un à chaque compte existant.
  `UserRead` le renvoie (`publicId`).
- **Serveur** : la table `users` passe en `AUTOINCREMENT`, comme `events` l'est déjà.
  Sous SQLite, cela demande de recréer la table dans la migration (`batch_alter_table`).
- **Front** : la base locale s'appelle `boarding-pass-account-<publicId>`.
  La clé `boarding-pass-rewards-seen-<numéro>` du `localStorage` suit la même règle.
- **Reprise des appareils déjà en service** : à la première ouverture après la mise à jour, si l'ancienne base `boarding-pass-user-<numéro>` existe et la nouvelle non, l'app recopie tout dans la nouvelle (journal, file d'envoi, profil), puis supprime l'ancienne.
  IndexedDB ne sait pas renommer une base.
  La file d'envoi doit survivre : c'est le seul endroit où vit une action pas encore synchronisée.
- **Compte gardé pour le mode avion** (`bp.account` dans `localStorage`) : il porte aussi `publicId`.
  Un compte gardé sans `publicId` (app pas encore mise à jour) est relu au prochain passage en ligne.

## Acceptance criteria

- [x] Migration testée dans les deux sens (`tests/test_migrations.py`) : chaque compte existant reçoit un `public_id` distinct.
  Mesure : base de 3 comptes et 600 événements, mêmes lignes et mêmes clés étrangères avant et après ; interrompue, elle laisse la base d'avant.
- [x] Un test supprime le dernier compte, en crée un autre, et vérifie que le numéro n'est pas réutilisé.
  Mesure : `test_numero_d_un_compte_supprime_jamais_reutilise`.
- [x] Un test du front ouvre deux comptes de même numéro et de `publicId` différents : chacun a sa base.
  Mesure : `accountDb.spec.ts`.
- [x] Un test de reprise : une ancienne base avec deux événements en file d'envoi est recopiée, les deux événements partent au serveur, l'ancienne base disparaît.
  Mesure : `accountDb.spec.ts`, et `e2e/local-db.spec.ts` dans Chromium : 702 actions, deux onglets, aucune perdue.
- [x] Hors ligne, l'app s'ouvre toujours sur le dernier compte connu.
  Mesure : `session.spec.ts`.
- [x] Doc à jour : `docs/architecture.md` (« Côté client »), `docs/api.md`.

## À vérifier sur un vrai téléphone

- Mettre à jour l'app sur un téléphone qui a déjà une progression et des actions en attente : rien ne manque après la mise à jour.
