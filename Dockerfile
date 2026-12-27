# syntax=docker/dockerfile:1
# (pour `ADD --checksum` et `RUN --mount=type=cache`, voir l'étape audio)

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


# ── Étape 2 : fichiers audio (thèmes, dictionnaire), générés par Kokoro ──────
# Hors du dépôt git : ils sont générés ici, et cette étape ne laisse que les MP3 à l'image
# finale (ni Kokoro ni son modèle). Voir docs/architecture.md, « Fichiers audio ».
FROM python:3.13-slim AS audio

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONPATH=/build

WORKDIR /build

# Versions figées : un fichier refait (cache perdu) doit sonner comme celui qu'on a écouté
RUN pip install --no-cache-dir \
    kokoro-onnx==0.6.1 phonemizer==3.6.0 espeakng-loader==0.2.4 onnxruntime==1.32.0 \
    lameenc==1.9.0 numpy==2.5.5

# Modèle Kokoro-82M (Apache 2.0) : mêmes adresses et empreintes que scripts/generate_audio.py
ADD --checksum=sha256:7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5 \
    https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx \
    /models/kokoro-v1.0.onnx
ADD --checksum=sha256:bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d \
    https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin \
    /models/voices-v1.0.bin

COPY backend/__init__.py ./backend/
COPY backend/content/ ./backend/content/
COPY scripts/generate_audio.py ./scripts/
COPY content/themes/ ./content/themes/
COPY content/vocabulary.json content/flights.json content/audio-index.json \
    content/audio-index-vocabulary.json ./content/

# Le cache /cache/audio survit aux constructions (et, en CI, aux runners : voir les workflows) :
# seuls les textes nouveaux ou modifiés se génèrent. Les MP3 en sortent par copie, un cache
# ne faisant pas partie de l'image. Les index régénérés doivent être ceux que le front embarque.
RUN --mount=type=cache,target=/cache/audio \
    python scripts/generate_audio.py --out /cache/audio --index /tmp/audio-index.json \
        --model-dir /models \
    && cmp /tmp/audio-index.json content/audio-index.json \
    && cmp /tmp/audio-index-vocabulary.json content/audio-index-vocabulary.json \
    && mkdir -p /audio && cp /cache/audio/*.mp3 /audio/


# ── uv, pour lire le fichier de verrouillage (rien de lui ne reste dans l'image finale) ──────
FROM ghcr.io/astral-sh/uv:0.14.0@sha256:63f073253f2826c7776cfd6072c08003422c4ada0ed87c7edc734ad2358f2c7f AS uv


# ── Étape 3 : runtime Python ─────────────────────────────────────────────────
# Désignée par empreinte : la même image de base à chaque construction, mise à jour par Dependabot.
# Les deux premières étapes gardent une étiquette : il n'en sort que des fichiers statiques, et une
# empreinte sur l'étape audio invaliderait ses couches (docs/architecture.md, « Dépendances »).
FROM python:3.13-slim@sha256:8ecf205d1da0963036b80808e1d91b2a92c6eb305ecf9e663b5b4934e33d0f1f AS runtime

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

# Utilisateur sans droits particuliers
RUN addgroup --system boarding && adduser --system --ingroup boarding boarding

WORKDIR /app

# Dépendances d'abord : cette couche ne change pas quand seul le code bouge.
# Versions et empreintes viennent de uv.lock ; `--locked` arrête la construction si le fichier
# ne suit plus pyproject.toml.
COPY pyproject.toml uv.lock ./
RUN --mount=from=uv,source=/uv,target=/bin/uv \
    uv export --locked --no-dev --no-emit-project --no-cache -o /tmp/requirements.txt \
    && pip install --no-cache-dir --require-hashes -r /tmp/requirements.txt \
    && mkdir -p backend && touch backend/__init__.py \
    && pip install --no-cache-dir --no-deps . \
    && rm -rf backend /tmp/requirements.txt

# Modèle Whisper de la reconnaissance vocale, téléchargé ici et jamais en production
# (licence vérifiée par le script, fiche gardée à côté des poids). Avant le code : la couche
# ne se refait que si les dépendances ou le modèle changent.
ARG ASR_MODEL=base.en
COPY scripts/fetch_asr_model.py /tmp/fetch_asr_model.py
RUN python /tmp/fetch_asr_model.py "$ASR_MODEL" /app/models/whisper \
    && rm -rf /app/models/whisper/.cache /tmp/fetch_asr_model.py
ENV ASR_MODEL=/app/models/whisper \
    HF_HUB_OFFLINE=1

# Audio avant le code : ces 60 Mo ne changent qu'avec le texte des thèmes et du dictionnaire
COPY --from=audio /audio ./frontend/dist/audio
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
