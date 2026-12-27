# BIZ-054 — Séance qu'on peut reprendre, et qu'on peut faire sans micro

Status: ✅ done
Type: feature · P2
Files: `frontend/src/views/SessionView.vue`, `frontend/src/views/session/`, `frontend/src/core/session.ts`, `frontend/src/views/HomeView.vue`, `frontend/src/components/voice/`, `docs/architecture.md`

## Pourquoi

Constaté le 2026-12-27.

- Le bouton de sortie d'une séance en cours ramène à l'accueil sans confirmation.
- Une séance quittée, ou coupée par un appel, repart de zéro : le programme n'est gardé nulle part.
- Dans les transports ou au bureau, l'apprenant ne peut pas parler.
  Le repli « Je l'ai dit » existe, mais il faut le retrouver à chaque phrase.

## What to build

- **Confirmation** : quitter une séance commencée ouvre une feuille « Mettre en pause » ou « Abandonner ».
- **Reprise** : le programme de la séance et l'étape atteinte sont gardés sur l'appareil.
  L'accueil propose « Reprendre ma séance » tant que la journée n'a pas changé.
  Le lendemain, la séance gardée est oubliée.
  Les événements déjà écrits au journal ne sont pas rejoués : seule la position dans le programme est gardée.
- **Sans micro** : un interrupteur au départ de la séance, « Je ne peux pas parler ».
  Pendant cette séance, les exercices à dire passent en écoute puis « Je l'ai dit », sans demander le micro.
  Le choix vaut pour la séance, pas pour le profil.
- La logique (que garder, quand l'oublier) vit dans `src/core/session.ts`, pure et testée.

## Acceptance criteria

- [x] Tests de `core` : séance gardée, reprise à la bonne étape, oubliée au changement de jour. (`core/__tests__/session.spec.ts`)
- [x] Parcours Playwright : trois étapes, sortie par « Mettre en pause », retour par l'accueil à la quatrième étape. (`e2e/pause.spec.ts`)
- [x] Recharger la page en pleine séance : l'accueil propose la reprise. (`e2e/pause.spec.ts`)
- [x] Une séance « sans micro » n'appelle jamais `getUserMedia`. (0 appel sur une séance entière, reconnaissance du navigateur comprise)
- [x] Les points d'une séance reprise sont les mêmes que ceux d'une séance faite d'une traite. (25 XP gagnés ailleurs pendant la pause : pas comptés dans la séance)
- [x] Vérifié au format mobile (375 × 667), en clair et en sombre, sans aucun son. (13 écrans par thème, aucun débordement en largeur)
- [x] Doc à jour : `docs/architecture.md` (séance).
