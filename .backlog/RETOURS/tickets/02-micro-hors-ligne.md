# BIZ-057 — Exercice au micro hors ligne

Status: ⬜ ready
Type: fix · P1
Files: `frontend/src/components/voice/MicButton.vue`, `frontend/src/services/voice/state.ts`, `frontend/src/components/shell/OfflineIndicator.vue`, `docs/architecture.md`

## Pourquoi

En mode avion, l'app laisse parler, puis dit « Vérifie ton réseau et réessaie » alors qu'elle se sait hors ligne.
« Je l'ai dit » est un petit lien, qui n'apparaît qu'après un essai raté.
La pastille « Hors ligne » recouvre la barre de progression de l'activité.

## What to build

- Hors ligne, le micro ne fait qu'enregistrer (mode `recordOnly`, déjà dans `MicButton.vue`) : l'apprenant compare « Moi » et la phrase.
- Consigne dès le départ : « Hors ligne, je ne peux pas vérifier ta voix. Enregistre-toi, compare, puis touche « Je l'ai dit ». ».
- « Je l'ai dit » est un vrai bouton, bien visible, dès le premier mot.
- La pastille ne recouvre ni la progression ni un bouton, dans une activité, une séance et les autres écrans, texte agrandi compris.
- La vérification revient seule avec le réseau, sans recharger ni attendre un essai réussi.
- Un réseau perdu pendant l'analyse garde l'enregistrement et passe à ce mode.

## Acceptance criteria

- [ ] Un parcours de bout en bout coupe le réseau, valide un mot, rétablit le réseau et retrouve la vérification.
- [ ] Les points et les révisions suivent la règle actuelle de « Je l'ai dit ».
- [ ] Les activités sans « Je l'ai dit » (`allowSaid` faux) disent clairement ce qui n'est pas possible hors ligne.
