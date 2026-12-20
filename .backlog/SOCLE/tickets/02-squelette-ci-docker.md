# CHR-001 — Squelette du dépôt, CI et image Docker

Status: ⬜ ready
Type: chore · P1
Files: `backend/`, `frontend/`, `pyproject.toml`, `Dockerfile`, `docker-compose.yml`, `.github/workflows/`, `.env.example`, `CLAUDE.md`

## What to build

Reprendre l'organisation de Solde :

- `pyproject.toml` (hatchling, Python 3.13), ruff, mypy, pytest, pytest-asyncio.
- `backend/` FastAPI avec `config.py` (pydantic-settings), `database.py` (SQLAlchemy async, aiosqlite), Alembic, route `GET /api/health`.
- `frontend/` Vite + Vue 3 + TypeScript, Pinia, vue-router, vue-i18n, Vitest, oxlint, eslint, prettier.
- `Dockerfile` multi-étapes : build Node, puis runtime Python non-root qui sert `frontend/dist` et l'API ; `HEALTHCHECK` sur `/api/health`.
  Le service worker et `index.html` sont servis sans cache ; les fichiers fingerprintés avec un cache long.
- `docker-compose.yml` : image `ghcr.io/davidp57/boarding-pass:latest`, volume `./data`, `env_file: .env`, port interne seulement (le reverse proxy fournit le HTTPS).
- Workflows : `ci.yml` (lint, types, tests back et front, validation des thèmes) et `docker.yml` (build et push GHCR, `latest` sur `main` seulement).
- `CLAUDE.md` du dépôt : commandes, conventions, règles du dépôt public.
- README : lancement local, déploiement Docker derrière un reverse proxy (exemple de bloc Caddy).

## Acceptance criteria

- [ ] `docker compose up` sert la page d'accueil et `/api/health` répond 200.
- [ ] La CI est verte sur un dépôt vide de fonctionnalités.
- [ ] Aucun secret dans le dépôt ; `.env.example` liste les variables.
