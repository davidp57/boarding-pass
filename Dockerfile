# ── Étape 1 : construire le front Vue ────────────────────────────────────────
FROM node:22-alpine AS frontend-builder

WORKDIR /build/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

# vite.config.ts lit la version dans pyproject.toml ; les thèmes et leur JSON Schema
# (d'où sont générés les types TypeScript) vivent dans content/
COPY pyproject.toml ../
COPY content/ ../content/
COPY frontend/ ./
# Commit de l'image, affiché dans les Réglages et sur /diag-micro (passé par le workflow)
ARG GIT_SHA=dev
RUN GIT_SHA="$GIT_SHA" npm run build-only


# ── Étape 2 : runtime Python ─────────────────────────────────────────────────
FROM python:3.13-slim AS runtime

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

# Utilisateur sans droits particuliers
RUN addgroup --system boarding && adduser --system --ingroup boarding boarding

WORKDIR /app

# Dépendances d'abord : cette couche ne change pas quand seul le code bouge
COPY pyproject.toml ./
RUN mkdir -p backend && touch backend/__init__.py \
    && pip install --no-cache-dir . \
    && rm -rf backend

# Modèle Whisper de la reconnaissance vocale, téléchargé ici et jamais en production
# (licence vérifiée par le script, fiche gardée à côté des poids). Avant le code : la couche
# ne se refait que si les dépendances ou le modèle changent.
ARG ASR_MODEL=base.en
COPY scripts/fetch_asr_model.py /tmp/fetch_asr_model.py
RUN python /tmp/fetch_asr_model.py "$ASR_MODEL" /app/models/whisper \
    && rm -rf /app/models/whisper/.cache /tmp/fetch_asr_model.py
ENV ASR_MODEL=/app/models/whisper \
    HF_HUB_OFFLINE=1

COPY backend/ ./backend/
COPY alembic.ini entrypoint.sh ./
COPY --from=frontend-builder /build/frontend/dist ./frontend/dist

# Le même commit, rendu par /api/health. En dernier : il change à chaque construction
ARG GIT_SHA=dev
ENV GIT_SHA=$GIT_SHA

# Pas de `USER` : entrypoint.sh démarre en root pour fixer les droits de /app/data,
# puis lance alembic et uvicorn sous `boarding` (setpriv, fourni par util-linux).
RUN mkdir -p /app/data && chown -R boarding:boarding /app/data

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/api/health', timeout=4)" || exit 1

ENTRYPOINT ["sh", "entrypoint.sh"]
