# TEC-010 — Reconnaissance vocale sur le serveur (Whisper)

Status: 🔄 in-progress
Type: feature · P0
Files: `backend/api/asr.py`, `backend/services/asr.py`, `Dockerfile`, `.github/workflows/ci.yml`, `frontend/src/services/voice/asr.ts`, `frontend/src/services/voice/server-asr.ts`, `frontend/src/components/voice/MicButton.vue`, `frontend/src/views/SettingsView.vue`, `frontend/src/views/DiagMicView.vue`, `docs/architecture.md`, `README.md`

## Pourquoi

Sur iPhone (iOS 18.7, Safari comme Firefox), la reconnaissance du navigateur n'accepte qu'une écoute par chargement de page.
Mesuré sur `/diag-micro` : la 1re écoute marche ; les suivantes reçoivent `start` et `audiostart`, puis plus rien.
Rien côté app ne le contourne (bug WebKit 321436).
Décision : transcrire sur le serveur, avec Whisper en local (modèle libre, aucune voix envoyée à un tiers).

## What to build

- `POST /api/asr`, réservé aux comptes connectés : un court enregistrement (WebM/Opus de Chrome, MP4/AAC de Safari), 15 s et 1 Mo au plus ; la réponse donne le texte reconnu.
- Transcription par faster-whisper sur CPU, int8, anglais forcé ; le modèle est chargé une fois, et les requêtes passent une à la fois.
- Limitation du débit par compte. L'audio et le texte reconnu ne sont jamais écrits sur disque ni journalisés.
- La phrase attendue n'est jamais donnée au modèle : on veut entendre ce qui a été dit, pas le corriger.
- Le modèle est téléchargé à la construction de l'image ; le test de fumée Docker appelle `/api/asr` avec un vrai fichier.
- Front : une stratégie de reconnaissance (navigateur ou serveur), choisie d'office selon le navigateur ou dans les Réglages.
  En mode serveur : un seul `getUserMedia`, l'enregistrement sert aussi à « Moi » ; fin de parole détectée sur le téléphone (1 s de silence), butoir de 10 s, appui pour arrêter.
  Hors ligne ou serveur en erreur : repli sur « Je l'ai dit ».
- `/diag-micro` : trois écoutes de suite en mode serveur, avec la durée d'aller-retour.

## Acceptance criteria

- [ ] Pytest de l'endpoint avec un modèle simulé (auth, taille, format, débit, rien sur disque), et un test lent qui transcrit un MP3 Kokoro.
- [ ] Vitest : choix de stratégie, fin de parole, repli.
- [ ] Taille du modèle choisie sur mesure (latence, mémoire), `mem_limit` à prévoir donnée.
- [ ] Vérification dans le navigateur intégré, au format mobile, sans aucun son.
- [ ] Ce qui reste à tester sur l'iPhone est écrit dans ce ticket.

## Notes

- 2026-12-21, mesure sur PC (2 threads, int8, phrase « Excuse me, is this seat free? » de 2 s, en WebM avec 0,3 s de silence avant et 1 s après) :

  | modèle | chargement | mémoire du processus | transcription |
  |---|---|---|---|
  | `tiny.en` | 0,6 s | 155 Mo | 0,26-0,33 s |
  | `base.en` | 0,7 s | 190 Mo | 0,55-0,65 s |
  | `small.en` | 1,1 s | 360 Mo | 1,7-1,9 s |

  Sur 40 phrases Kokoro (voix de synthèse, très nette), `tiny.en` et `small.en` reconnaissent les 40, `base.en` 37 : ces phrases ne départagent pas les modèles.
  Le VPS a 2 vCPU (AMD EPYC 9355P) et 8 Go, dont 5 Go libres.
