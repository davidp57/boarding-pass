# Boarding Pass ✈️

Une webapp pour apprendre à **parler** anglais, pensée pour des francophones débutants.

Les apps classiques font beaucoup lire et écrire.
Boarding Pass fait parler : chaque activité se termine par une production orale, vérifiée par la reconnaissance vocale du navigateur.
Les séances durent 10 minutes au plus, sur téléphone, avec une ambiance de jeu vidéo plutôt que de salle de classe.

## Principes

- Audio partout : chaque mot et chaque phrase se lit à voix haute, en vitesse normale ou lente.
- Une prononciation approchée pour francophones sous chaque mot (« breakfast » → « brèk-feust »).
- Vérification au micro, avec un repli « Je l'ai dit » quand le micro manque.
- Répétition espacée (Leitner) pour le vocabulaire.
- XP, niveaux, série de jours, missions, badges en tampons de passeport, récompenses réelles.
- Plusieurs comptes, chacun avec ses thèmes, son niveau et ses réglages.
- Fonctionne hors ligne ; la progression se synchronise au retour du réseau.
- Le contenu vit dans des fichiers de thème JSON : ajouter un thème ne demande pas de toucher au code.

## Stack

- Backend : Python 3.13, FastAPI, SQLAlchemy async, SQLite, Alembic.
- Frontend : Vue 3, TypeScript, Vite, Pinia, vue-router, PWA.
- Déploiement : une image Docker publiée sur GHCR, derrière un reverse proxy HTTPS.

Les choix et leurs raisons sont dans [docs/architecture.md](docs/architecture.md).

## État

Projet en construction : le squelette (backend, frontend, image Docker, CI) est en place, les fonctionnalités arrivent lot par lot.
Le backlog est dans [.backlog/](.backlog/README.md), l'ordre des lots dans [docs/roadmap.md](docs/roadmap.md).
Les consignes pour contribuer sont dans [CLAUDE.md](CLAUDE.md).

## Lancer en local

Prérequis : Python 3.13, Node 22.

```bash
# Backend (terminal 1)
python -m venv .venv
.venv/bin/pip install -e ".[dev]"      # sous Windows : .venv\Scripts\pip
.venv/bin/alembic upgrade head
.venv/bin/uvicorn backend.main:app --reload

# Frontend (terminal 2)
cd frontend
npm ci
npm run dev
```

Ouvrir <http://localhost:5173> : Vite relaie `/api` vers le backend sur le port 8000.
Sans fichier `.env`, tout fonctionne en local avec les valeurs par défaut.

## Déployer avec Docker

L'image est publiée sur GHCR : `ghcr.io/davidp57/boarding-pass` (`latest` suit la branche `main`).

1. Sur le serveur, créer un dossier avec `docker-compose.yml` et un fichier `.env` copié de [`.env.example`](.env.example).
2. Renseigner `JWT_SECRET_KEY` (`python -c "import secrets; print(secrets.token_hex(32))"`).
3. Lancer `docker compose up -d`. Les données (SQLite) vivent dans `./data`.

Le conteneur n'ouvre aucun port sur l'extérieur : un reverse proxy fournit le HTTPS, indispensable au micro et au service worker.
Si Caddy tourne aussi dans Docker, mettre les deux conteneurs sur un même réseau et écrire dans le `Caddyfile` :

```caddyfile
boarding.example.org {
    encode zstd gzip
    reverse_proxy boarding-pass:8000
}
```

Si Caddy tourne directement sur l'hôte, publier le port en local seulement (`ports: ["127.0.0.1:8000:8000"]` dans le compose) et viser `reverse_proxy 127.0.0.1:8000`.
Pour tester l'image sans proxy, ajouter `ports: ["8000:8000"]` et mettre `COOKIE_SECURE=false` dans `.env`.

Le conteneur applique les migrations Alembic à chaque démarrage.
Son état de santé se lit sur `GET /api/health`.

## Licence

[MIT](LICENSE).
