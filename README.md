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

Projet en cours de cadrage.
Le backlog est dans [.backlog/](.backlog/README.md), l'ordre des lots dans [docs/roadmap.md](docs/roadmap.md).

## Licence

[MIT](LICENSE).
