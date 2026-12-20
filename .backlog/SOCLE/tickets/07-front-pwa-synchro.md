# TEC-004 — Front : coquille, design system, PWA et synchro

Status: ⬜ ready
Type: feature · P1
Files: `frontend/src/`, `frontend/vite.config.ts`

## What to build

- Design system maison depuis les tokens de BIZ-001 : couleurs, typographies, boutons, cartes, barre de progression ; thème clair et sombre ; `prefers-reduced-motion`.
- Navigation basse : Accueil, Thèmes, Défi à deux, Progrès ; écrans vides mais navigables.
- Écrans de connexion, d'inscription par invitation, de réinitialisation ; page admin minimale (TEC-001).
- Écran Réglages : voix, vitesse, genre (`f`, `m`, `neutre`), sons, niveau, thèmes actifs.
- PWA avec `vite-plugin-pwa` : manifest (nom « Boarding Pass », icônes), service worker qui précache l'app et les thèmes ; invite d'installation.
- File d'événements : écriture dans IndexedDB, envoi par lots à `POST /api/events` au retour du réseau et au démarrage, récupération par curseur, dédoublonnage par `id`.
- Indicateur discret « hors ligne, N actions en attente ».

## Acceptance criteria

- [ ] L'app s'installe sur Chrome Android et s'ouvre en mode avion.
- [ ] Des événements créés hors ligne partent au retour du réseau, une seule fois.
- [ ] Cibles tactiles de 44 px au moins, contrastes AA en clair et en sombre.
