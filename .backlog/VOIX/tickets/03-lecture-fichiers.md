# TEC-009 — Lecture des fichiers audio

Status: ✅ done
Type: feature · P1
Files: `frontend/src/services/voice/tts.ts`, `frontend/src/services/voice/audio.ts`, `frontend/vite.config.ts`, `backend/main.py`, `docs/architecture.md`

## What to build

- `speak()` joue le fichier du texte pour l'accent du profil s'il existe, sinon la synthèse du navigateur.
- `play()` part dans le geste de l'apprenant, sans attente avant ; un seul élément `<audio>` sert toutes les lectures.
- La vitesse lente se règle par `playbackRate`, hauteur préservée.
- Le service worker met les fichiers en cache au fil de l'usage, avec les lectures partielles de Safari ; rien n'est préchargé.
- Un fichier introuvable (hors ligne, jamais écouté) bascule sur la synthèse du navigateur.

## Acceptance criteria

- [x] Tests Vitest : fichier présent, fichier absent, échec de lecture, vitesse lente.
- [x] Hors ligne, une phrase déjà écoutée se rejoue depuis le cache.
- [x] Sans aucun fichier, l'app se comporte comme avant.

## Notes

- 2026-12-21 : dans le navigateur intégré (lectures muettes), « Lentement » joue le fichier Kokoro à 0,7, hauteur préservée, sans synthèse ; les répliques enchaînées seules (scène, quête, shadowing) jouent aussi les fichiers.
- Le fichier joué entre dans le cache `audio` du service worker (vérifié dans `caches`) ; un test pytest vérifie que le serveur répond 206 aux requêtes partielles.
- Sans index (`import.meta.glob` vide) ou sans fichier pour un texte, `speak()` garde la synthèse du navigateur (tests Vitest).
- Reste à tester sur iPhone : lecture depuis le geste, puis enchaînement automatique des répliques sur le même élément `<audio>`.
