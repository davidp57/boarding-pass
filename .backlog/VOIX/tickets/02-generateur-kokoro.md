# TEC-008 — Générateur audio Kokoro

Status: 🔄 in-progress
Type: feature · P1
Files: `scripts/generate_audio.py`, `backend/content/schema.py`, `content/theme.schema.json`, `frontend/src/types/generated/theme.ts`, `frontend/public/audio/`, `tests/test_generate_audio.py`, `docs/architecture.md`, `README.md`

## What to build

- Un script Python lit `content/themes/*.json`, collecte chaque texte anglais (mots, exemples, répliques, choix, questions, indices, réponses modèles, messages, jargon) et génère un MP3 par texte et par accent.
- Le nom du fichier est l'empreinte du texte prononcé, de la voix et de la version du générateur : seuls les textes nouveaux ou modifiés se génèrent ; les fichiers qui ne servent plus sont supprimés.
- Un index `audio/index.json` relie chaque texte affiché à son fichier, par accent.
- Champ facultatif `speechFixes` d'un thème (`{ match, say }`) pour corriger une prononciation, réservé au générateur ; le validateur refuse une correction qui ne s'applique à rien.
- Le modèle se télécharge au premier lancement dans un cache hors du dépôt.

## Acceptance criteria

- [ ] Relancer le script sans changement ne génère rien.
- [ ] Modifier un texte ne régénère que lui, pour les deux accents.
- [ ] Les fichiers sont des MP3 mono 24 kHz, de durée cohérente avec la longueur du texte.
- [ ] Le validateur des thèmes reste vert ; pytest couvre le script sans charger le modèle.
