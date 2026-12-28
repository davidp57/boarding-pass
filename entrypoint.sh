#!/bin/sh
set -e

# Démarre en root pour réparer les droits de ./data (monté depuis l'hôte, créé par root
# au premier `docker compose up`), puis relance ce script sous l'utilisateur `boarding`.
if [ "$(id -u)" = "0" ]; then
    mkdir -p /app/data
    chown -R boarding:boarding /app/data
    exec setpriv --reuid=boarding --regid=boarding --init-groups --no-new-privs sh "$0" "$@"
fi

# Ici le processus n'est plus root : migrations, puis serveur
alembic upgrade head
# uvicorn lit FORWARDED_ALLOW_IPS dans l'environnement ; sans elle, il ne croit aucun proxy
exec uvicorn backend.main:app --host 0.0.0.0 --port 8000 --proxy-headers
