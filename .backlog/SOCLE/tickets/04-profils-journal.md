# TEC-002 — Profils et journal d'événements

Status: ⬜ ready
Type: feature · P1
Files: `backend/models/`, `backend/api/profile.py`, `backend/api/events.py`, `alembic/versions/`, `tests/`

## What to build

- Profil (un par compte) : prénom affiché, fuseau horaire, niveau, thèmes actifs, voix (`en-US` ou `en-GB`), vitesse lente, genre (`f`, `m` ou `neutre`, qui accorde les titres et les traductions), sons activés, récompenses réelles (libellé, seuil d'XP).
  `GET /api/profile` et `PUT /api/profile` (dernier qui écrit gagne, avec `updatedAt`).
- Journal : table `events` (id fourni par le client, utilisateur, `ts` client, `type`, `payload` JSON, `seq` serveur croissant).
- `POST /api/events` : reçoit un lot d'événements ; un `id` déjà connu est ignoré ; répond avec les `id` acceptés.
- `GET /api/events?after=<seq>` : renvoie les événements de l'utilisateur après le curseur, paginés.
- Validation légère côté serveur : type connu, taille du payload bornée. Le serveur ne calcule pas l'état du jeu.

Voir le format dans [docs/architecture.md](../../../docs/architecture.md#journal-dévénements).

## Acceptance criteria

- [ ] Renvoyer deux fois le même lot ne crée aucun doublon.
- [ ] Deux appareils qui envoient chacun leurs événements récupèrent ceux de l'autre par le curseur.
- [ ] Un utilisateur ne lit jamais les événements ni le profil d'un autre.
