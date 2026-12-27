# BIZ-045 — Parcours d'accueil en quatre écrans

Status: ⬜ ready
Type: feature · P1
Files: `frontend/src/views/` (nouvel écran), `frontend/src/router/index.ts`, `frontend/src/stores/profile.ts`, `frontend/src/views/auth/RegisterView.vue`, `frontend/e2e/invitation.spec.ts`, `design/index.html`, `docs/design-system.md`

## Pourquoi

Un compte neuf arrive sur un accueil vide, et son bouton principal mène à une impasse (voir le PRD).
Il lui faut trouver seul les réglages, puis la section des thèmes, avant de dire son premier mot.

## What to build

Un écran plein cadre, en quatre étapes, avec la barre d'étapes existante (`StepsBar`).

1. **Toi** : le prénom affiché dans l'app, et l'accord des titres (au féminin, au masculin, neutre).
2. **Ton niveau** : débutant, intermédiaire ou avancé, chacun avec une phrase d'exemple en anglais et sa traduction.
3. **Tes destinations** : le tableau des départs ; l'apprenant met un à trois thèmes à bord.
   Le bouton « Continuer » reste inactif sans thème.
4. **Ton micro** : la demande d'autorisation part d'un bouton, puis un mot à dire pour l'essai.
   Si le micro manque ou est refusé, l'écran explique le repli « Je l'ai dit » ; l'étape ne bloque jamais.

Le dernier bouton, « Embarquer », ouvre la première séance.

- **Quand** : après l'inscription, et à l'ouverture de l'app tant que le profil n'a jamais été modifié (voir le PRD).
- **Plus tard** : un lien discret, à chaque étape, mène à l'accueil.
  Ce qui est déjà saisi est gardé.
- **Enregistrement** : chaque étape écrit dans le profil par `useProfileStore().save`, comme les réglages.
  Hors ligne, le parcours marche : le profil part au retour du réseau.
- **Aucune règle de jeu** dans l'écran : il ne fait que remplir le profil.
- Maquette (`design/index.html`) et doc du design system à jour.

## Acceptance criteria

- [ ] Parcours Playwright : invitation, inscription, quatre étapes, arrivée sur le départ de la séance avec un programme non vide.
- [ ] Un compte dont le profil a déjà été modifié n'entre jamais dans le parcours.
- [ ] « Plus tard » à l'étape 2 : le prénom saisi à l'étape 1 est dans le profil.
- [ ] Micro refusé : l'étape 4 l'explique et laisse terminer.
- [ ] Vérifié au format mobile (375 × 667), en clair et en sombre, sans aucun son.
- [ ] Doc à jour : `docs/design-system.md`, maquette.

## À vérifier sur un vrai téléphone

- iPhone et Android : la demande d'autorisation du micro s'affiche à l'étape 4, et l'essai entend le mot.
