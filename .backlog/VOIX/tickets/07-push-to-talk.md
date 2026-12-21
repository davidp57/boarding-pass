# BIZ-020 — Maintenir pour parler, version visible, « J'ai entendu »

Status: 🚧 in-progress
Type: feature · P0
Files: `frontend/src/components/voice/MicButton.vue`, `frontend/src/services/voice/asr.ts`, `frontend/src/services/voice/server-asr.ts`, `frontend/src/services/voice/level.ts`, `frontend/src/services/voice/diagnostic.ts`, `frontend/src/views/SettingsView.vue`, `frontend/src/views/DiagMicView.vue`, `frontend/vite.config.ts`, `Dockerfile`, `.github/workflows/docker.yml`, `backend/main.py`, `docs/architecture.md`, `README.md`

## Pourquoi

Essai sur iPhone (Safari, iOS 27) de la reconnaissance par le serveur : Whisper transcrit bien, mais la fin de parole n'est jamais détectée.
L'apprenant doit toucher le micro pour parler, puis le toucher encore pour envoyer.
Cause probable : l'analyseur de niveau sonore n'est relié à aucune sortie, et Safari ne lui envoie alors aucun signal.
Décision de David : un vrai push-to-talk, comme une messagerie vocale.

Deux manques à côté : on ne sait pas quelle version tourne sur le téléphone, et l'apprenant ne voit pas toujours ce que l'app a compris quand elle refuse sa phrase.

## What to build

- **Maintenir pour parler** sur `MicButton`, dans toutes les activités, la séance et les bonus.
  - Le doigt maintenu sur le micro enregistre ; le relâcher envoie.
  - Un appui court (moins de 300 ms) garde l'ancien mode : un appui pour commencer, un appui pour envoyer.
  - Glisser le doigt hors du bouton puis relâcher annule la tentative, sans compter d'échec.
  - Pendant l'appui, le bouton grossit et une jauge suit le niveau de la voix.
  - Espace ou Entrée maintenus font la même chose au clavier.
  - Pas de menu contextuel, de sélection de texte, de loupe ni de défilement pendant l'appui.
  - Libellés : « Maintiens pour parler », « Relâche pour envoyer », « J'analyse… ».
  - Mode serveur : plus de détection de silence, le butoir de 10 s reste.
    Mode navigateur : le navigateur repère seul la fin ; relâcher appelle `stop()`.
- **Version visible** : le commit de l'image, injecté au build (`GIT_SHA`), dans les Réglages, en tête du journal de `/diag-micro` et dans `/api/health`.
- **« J'ai entendu »** : toute réponse orale refusée montre ce que l'app a entendu, sans jugement.

## Acceptance criteria

- [ ] Vitest : maintien et relâche, appui court, annulation en glissant hors du bouton, clavier, butoir, « J'ai entendu ».
- [ ] La jauge sous Safari : analyseur relié à une sortie muette (gain 0), rien n'est joué.
- [ ] Version en local : `dev` ; dans l'image : le commit.
- [ ] Vérification dans le navigateur intégré, au format mobile, en clair et en sombre, sans aucun son.
- [ ] Ce qui reste à tester sur l'iPhone est écrit dans ce ticket.
