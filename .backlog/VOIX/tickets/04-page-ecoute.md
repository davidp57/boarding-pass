# BIZ-018 — Page d'écoute des fichiers audio

Status: 🔄 in-progress
Type: feature · P2
Files: `frontend/src/views/ListenView.vue`, `frontend/src/router/index.ts`, `docs/design-system.md`

## What to build

- Une route réservée à l'admin liste, thème par thème, tous les textes anglais avec leur audio, pour chaque accent.
- Rien ne se lance seul : chaque fichier se joue d'un geste.
- Un texte sans fichier est signalé.
- La page dit comment corriger un mot raté (`speechFixes`).

## Acceptance criteria

- [ ] Tous les textes du catalogue apparaissent, avec leurs deux accents.
- [ ] La page n'est pas accessible à un compte non admin.
