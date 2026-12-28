# TEC-008 — Générateur audio Kokoro

Status: ✅ done
Type: feature · P1
Files: `scripts/generate_audio.py`, `backend/content/schema.py`, `content/theme.schema.json`, `frontend/src/types/generated/theme.ts`, `frontend/public/audio/`, `tests/test_generate_audio.py`, `docs/architecture.md`, `README.md`

## What to build

- Un script Python lit `content/themes/*.json`, collecte chaque texte anglais (mots, exemples, répliques, choix, questions, indices, réponses modèles, messages, jargon) et génère un MP3 par texte et par accent.
- Le nom du fichier est l'empreinte du texte prononcé, de la voix et de la version du générateur : seuls les textes nouveaux ou modifiés se génèrent ; les fichiers qui ne servent plus sont supprimés.
- Un index `audio/index.json` relie chaque texte affiché à son fichier, par accent.
- Champ facultatif `speechFixes` d'un thème (`{ match, say }`) pour corriger une prononciation, réservé au générateur ; le validateur refuse une correction qui ne s'applique à rien.
- Le modèle se télécharge au premier lancement dans un cache hors du dépôt.

## Acceptance criteria

- [x] Relancer le script sans changement ne génère rien.
- [x] Modifier un texte ne régénère que lui, pour les deux accents.
- [x] Les fichiers sont des MP3 mono 24 kHz, de durée cohérente avec la longueur du texte.
- [x] Le validateur des thèmes reste vert ; pytest couvre le script sans charger le modèle.

## Notes

- 2026-12-21 : 702 fichiers (351 textes × 2 accents), 6,7 Mo, 6 minutes de génération sur le PC du mainteneur.
  Vérifiés par ffprobe : tous MP3, 24 kHz, mono, 48 kbit/s ; de 0,7 à 3,6 s, durée proportionnelle à la longueur du texte (un seul écart à 2×, « one more! »). Aucun écouté.
- L'index vit dans `content/audio-index.json` : le front l'embarque dans un morceau à part du bundle.
- Reste : l'écoute humaine de la page `/ecoute` pour repérer les mots ratés, puis des `speechFixes` au besoin.
