# TEC-011 — Micro instantané en mode serveur, signal « Parle ! »

Status: ✅ done — validé sur iPhone le 2026-12-21
Type: feature · P0
Files: `frontend/src/services/voice/recorder.ts`, `frontend/src/services/voice/server-asr.ts`, `frontend/src/components/voice/MicButton.vue`, `docs/architecture.md`, `docs/design-system.md`

## Pourquoi

Essai sur iPhone (Safari, iOS 27, reconnaissance par le serveur) : qui parle dès l'appui perd le début de sa phrase.
Mesuré sur `/diag-micro` : 0,95 s entre l'appui et `audiostart` au premier essai, environ 0,4 s ensuite.
Cause : chaque tentative rouvre `getUserMedia`, puis coupe les pistes à la fin (correctif de la PR #18).

## What to build

- En mode serveur, le flux du micro reste ouvert pendant tout un exercice.
  Il s'ouvre au premier appui et reste ouvert entre les tentatives.
  Il se ferme quand on quitte l'activité, la séance ou la page, et quand l'app passe en arrière-plan (`visibilitychange`).
  L'enregistrement démarre alors sur ce flux déjà ouvert.
- Le mode navigateur (Chrome Android, ordinateur) ne change pas : couper les pistes y protège du bug WebKit.
- Signal « Parle ! » : le bouton change de couleur et l'anneau apparaît seulement quand le micro capte vraiment.
  Avant ça, l'état « Une seconde… ».

## Acceptance criteria

- [x] Mode serveur : deux tentatives de suite n'appellent `getUserMedia` qu'une fois.
- [x] Le flux se ferme en quittant le micro (démontage), en arrière-plan et en fermant la page.
- [x] Mode navigateur : les pistes se coupent à chaque fin de tentative, comme avant.
- [x] « Une seconde… » tant que le micro ne capte pas, puis « Parle ! » avec la couleur et l'anneau.
- [x] Doc à jour : « Se réécouter », « Reconnaissance sur le serveur », design system du micro.

## À vérifier sur iPhone

- Le début de la phrase n'est plus coupé dès le deuxième appui.
- Avec un flux micro ouvert, iOS peut envoyer la lecture vers l'écouteur ou baisser le volume de « Modèle » et des voix.
  `navigator.audioSession.type` n'est pas réglé (effet non garanti, non mesurable ici) ; parade si le défaut se voit : couper le flux gardé avant chaque lecture.
