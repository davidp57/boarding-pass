# BIZ-060 — Audio hors ligne : prévenir quand il manque, télécharger le dictionnaire

Status: ⬜ ready
Type: fix · P2
Files: `frontend/src/services/voice/tts.ts`, `frontend/src/services/voice/audio.ts`, `frontend/src/components/voice/SpeakButton.vue`, `frontend/src/activities/`, `frontend/src/components/themes/OfflineAudio.vue`, `frontend/src/views/DictionaryView.vue`

## Pourquoi

Essai sur iPhone en mode avion, le 2026-12-28 : écouter un texte dont l'audio n'est pas téléchargé ne joue rien, et rien ne le dit.
Dans le code, `speak` attend le fichier jusqu'à 4 s, puis passe à la synthèse du navigateur.
Hypothèse à confirmer : sur iPhone, cette synthèse part trop tard après l'appui, reste muette, et `speechGuardMs` la tient pour finie, donc aucune erreur n'est affichée.

## What to build

- Hors ligne, un audio absent de l'appareil donne tout de suite un message : « Cet audio n'est pas sur ton téléphone. Télécharge-le depuis la page du thème quand tu auras du réseau. ».
- Le dictionnaire se télécharge comme un thème : même bouton « Disponible hors ligne » (`OfflineAudio.vue`), avec le poids annoncé avant, pour l'accent du profil.
  Le message y renvoie : « Télécharge-le depuis le dictionnaire quand tu auras du réseau. ».
- Les lectures lancées par l'app (quiz d'écoute, scène, shadowing, chaîne) préviennent aussi, une seule fois par activité, et l'exercice reste faisable.
- En ligne, rien ne change.

## Acceptance criteria

- [ ] Hors ligne, aucun bouton d'écoute ne reste sans son ni message.
- [ ] Un audio présent sur l'appareil se lit toujours hors ligne.
- [ ] Un parcours de bout en bout couvre les deux cas.
- [ ] Le dictionnaire téléchargé se lit en entier hors ligne, mots et phrases.
- [ ] Le téléchargement s'annule et se reprend, et un manque de place est dit clairement.
