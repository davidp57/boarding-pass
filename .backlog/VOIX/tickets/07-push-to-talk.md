# BIZ-020 — Maintenir pour parler, version visible, « J'ai entendu »

Status: 🧑 waiting-human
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

- [x] Vitest : maintien et relâche, appui court, annulation en glissant hors du bouton, clavier, butoir, « J'ai entendu ».
- [x] La jauge sous Safari : analyseur relié à une sortie muette (gain 0), rien n'est joué.
- [x] Version en local : `dev` ; dans l'image : le commit.
- [x] Vérification dans le navigateur intégré, au format mobile, en clair et en sombre, sans aucun son.
- [x] Ce qui reste à tester sur l'iPhone est écrit dans ce ticket.

## Notes

- La détection de silence (`endpoint.ts`) est supprimée : c'est l'apprenant qui dit quand sa phrase est finie.
  La mesure du niveau ne sert plus qu'à la jauge (`level.ts`).
- 2026-12-21, vérifié dans le navigateur intégré (Chromium, format mobile, reconnaissance réglée sur « Serveur », Whisper `base.en` local), sans aucun son : faux micro qui lit un MP3 Kokoro dans un flux jamais relié aux haut-parleurs, lecture et synthèse remplacées par des doubles muets, sons du profil coupés.
  Le maintien est simulé par des événements pointeur : le panneau ne sait pas garder un clic enfoncé.
  - Maintien sur la vitrine : « Relâche pour envoyer », bouton à 1,12, anneau qui suit la voix (niveau de 0,78 pendant la phrase, 0 après).
    Deux secondes de silence, doigt posé : rien ne part.
    Relâcher : « J'analyse… », puis « Parfait ! » 1,3 s après (modèle chargé à froid) ; un seul `getUserMedia`.
  - Phrase refusée : « Presque ! » et « J'ai entendu : *Good evening, do you have a reservation?* », en clair et en sombre.
  - Glisser hors du bouton : « Relâche pour annuler », « Rien ne sera envoyé. » ; relâcher là ramène au repos, sans envoi à `/api/asr`.
  - Réglages : « Version 0.1.0 (abc1234) » ; `/diag-micro` commence par « Boarding Pass 0.1.0 (abc1234) » ; `/api/health` rend `commit`.
- Reste à tester sur l'iPhone (David), une fois l'image `develop` déployée :
  1. Réglages : la version montre le commit de la PR (7 caractères), pas `dev`.
  2. Une activité avec micro : garde le doigt sur le micro, dis la phrase, relâche. La phrase part-elle au relâcher, sans second appui ?
  3. Pendant l'appui : pas de loupe, pas de menu « Copier », pas de sélection de texte, la page ne défile pas.
  4. Pendant l'appui, l'anneau autour du micro bouge-t-il avec ta voix, ou pulse-t-il régulièrement ? S'il pulse, Safari ne donne pas le niveau : dis-le-moi.
  5. Glisse le doigt hors du micro puis relâche : retour à « Maintiens pour parler », sans « Presque ! ».
  6. Un appui bref : l'écoute continue (« Touche le micro pour envoyer. ») ; un second appui envoie.
  7. Après une écoute, « Modèle » et les voix de l'app sortent-elles toujours au bon volume, sur le haut-parleur ? La jauge relie un gain muet à la sortie audio : c'est elle qui pourrait changer le routage.
