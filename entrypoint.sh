#!/bin/sh
set -e

# Applique les migrations, puis lance le serveur
alembic upgrade head
exec uvicorn backend.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips='*'
