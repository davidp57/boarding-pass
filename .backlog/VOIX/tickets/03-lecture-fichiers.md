# TEC-009 — Lecture des fichiers audio

Status: 🔄 in-progress
Type: feature · P1
Files: `frontend/src/services/voice/tts.ts`, `frontend/src/services/voice/audio.ts`, `frontend/vite.config.ts`, `backend/main.py`, `docs/architecture.md`

## What to build

- `speak()` joue le fichier du texte pour l'accent du profil s'il existe, sinon la synthèse du navigateur.
- `play()` part dans le geste de l'apprenant, sans attente avant ; un seul élément `<audio>` sert toutes les lectures.
- La vitesse lente se règle par `playbackRate`, hauteur préservée.
- Le service worker met les fichiers en cache au fil de l'usage, avec les lectures partielles de Safari ; rien n'est préchargé.
- Un fichier introuvable (hors ligne, jamais écouté) bascule sur la synthèse du navigateur.

## Acceptance criteria

- [ ] Tests Vitest : fichier présent, fichier absent, échec de lecture, vitesse lente.
- [ ] Hors ligne, une phrase déjà écoutée se rejoue depuis le cache.
- [ ] Sans aucun fichier, l'app se comporte comme avant.
