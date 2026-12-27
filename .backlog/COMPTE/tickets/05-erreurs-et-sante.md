# TEC-022 — Erreurs du front remontées, santé qui interroge la base

Status: ⬜ ready
Type: feature · P2
Files: `frontend/src/main.ts`, `frontend/src/services/api/`, `backend/api/` (nouvelle route), `backend/main.py`, `docker-compose.yml`, `tests/test_health.py`, `docs/api.md`, `README.md`

## Pourquoi

- Le front n'a ni `app.config.errorHandler`, ni écoute de `unhandledrejection` : une erreur chez un apprenant ne laisse aucune trace, et il faut la page `/diag-micro` et un copier-coller pour en savoir plus.
- `/api/health` répond « ok » sans toucher la base : un fichier SQLite illisible laisse le conteneur « sain ».
- Le `docker-compose.yml` ne borne pas les journaux du conteneur.

## What to build

- **Front** : un gestionnaire d'erreurs global (`errorHandler`, `error`, `unhandledrejection`).
  Il envoie au serveur le message, la pile, la route, la version et le commit de l'app.
  Jamais le contenu d'un champ, ni la voix, ni le texte reconnu.
  Hors ligne, l'erreur est perdue : pas de file d'attente pour ça.
  Au plus cinq envois par ouverture de l'app.
- **Serveur** : `POST /api/client-errors`, pour un compte connecté, bornée en taille (4 Ko) et en rythme.
  Elle écrit une ligne dans le journal du serveur, au niveau `WARNING`, avec le numéro du compte.
  Pas de table : le journal du conteneur suffit à cette échelle.
- **Santé** : `/api/health` exécute `SELECT 1` ; en cas d'échec, 503.
  Le `HEALTHCHECK` de l'image s'en sert déjà.
- **Journaux** : rotation dans le `docker-compose.yml` (`max-size`, `max-file`).
- **Surveillance** : le `README.md` explique comment brancher un service externe sur `/api/health`, et quoi surveiller sur le disque.

## Acceptance criteria

- [ ] Test du front : une erreur levée dans un composant appelle la route, une seule fois.
- [ ] Test du serveur : corps trop gros refusé (413), rythme limité (429), ligne écrite sans donnée de l'apprenant.
- [ ] Test de santé : base illisible, la route répond 503.
- [ ] Doc à jour : `docs/api.md`, `README.md`.
