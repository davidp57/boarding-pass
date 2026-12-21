# TEC-013 — Audio généré à la construction de l'image

Status: ⬜ ready
Type: tech · P1
Files: `scripts/generate_audio.py`, `Dockerfile`, `.github/workflows/`, `frontend/public/audio/`

## What to build

Avec 12 thèmes à 3 niveaux, l'audio Kokoro passe d'environ 700 fichiers à environ 6 000 (environ 60 Mo).
Les fichiers sortent du dépôt git : ils sont générés pendant la construction de l'image Docker, avec un cache (empreinte du texte et de la voix) pour ne refaire que ce qui change.
Le développement local garde un moyen simple de générer l'audio.

## Acceptance criteria

- [ ] Plus aucun MP3 dans le dépôt ; `frontend/public/audio/` est ignoré par git.
- [ ] Une construction de l'image sans changement de texte ne régénère rien (cache mesuré).
- [ ] Le test de fumée Docker vérifie qu'un fichier audio est servi.
