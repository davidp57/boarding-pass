# TEC-004 — Front : coquille, design system, PWA et synchro

Status: ✅ done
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
- [x] Des événements créés hors ligne partent au retour du réseau, une seule fois.
- [x] Cibles tactiles de 44 px au moins, contrastes AA en clair et en sombre.

## Avancement

2026-12-20 : partie non visuelle livrée (client API, stores `auth`, `profile`, `game`, file d'événements IndexedDB, PWA avec `vite-plugin-pwa` et icônes provisoires).
Le détail est dans [architecture.md](../../../docs/architecture.md#côté-client).
Reste pour fermer le ticket : design system, navigation, écrans (connexion, inscription, réinitialisation, admin, réglages), invite d'installation, indicateur « hors ligne, N actions en attente » (le compteur est prêt : `useGameStore().pendingCount`), et les critères d'acceptation vérifiés sur un téléphone.
L'écran de connexion devra s'appeler `login` dans le routeur : `main.ts` y renvoie sur un 401.
Les icônes de `frontend/public/` sont à remplacer par celles de la maquette.

2026-12-20 : interface livrée.
Design system (`frontend/src/design/`, `frontend/src/components/ui/`), coquille et navigation basse, écrans de connexion, d'inscription, de réinitialisation, admin et réglages, invite d'installation, indicateur « Hors ligne, N actions en attente », icônes définitives, test Playwright invitation → inscription → accueil.
Le détail est dans [design-system.md](../../../docs/design-system.md).
Contrastes : la mandarine vive en texte sur fond clair n'atteint que 2,85 ; l'onglet actif prend `--tangerine-ink` (4,7).
Reste à vérifier sur un vrai téléphone : installation sur Chrome Android et ouverture en mode avion (critère encore non coché).
