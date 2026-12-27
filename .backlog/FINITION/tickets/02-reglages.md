# BIZ-053 — Réglages en sous-pages, apparence au choix

Status: ⬜ ready
Type: feature · P2
Files: `frontend/src/views/SettingsView.vue`, `frontend/src/views/` (sous-pages), `frontend/src/router/index.ts`, `frontend/src/design/base.css`, `frontend/index.html`, `frontend/src/components/themes/CallsignCard.vue`, `docs/design-system.md`

## Pourquoi

Constaté le 2026-12-27.

- Les réglages tiennent sur une seule page de plusieurs écrans, en cinq sections : « Toi », « Voix et sons », « Thèmes actifs », « Récompenses réelles », « L'app ».
- L'app suit le mode clair ou sombre du téléphone, sans choix possible.
- Le choix de l'indicatif radio s'affiche pour tout le monde, alors qu'il ne sert qu'au thème « Pilote de chasse ».

## What to build

- **Une page d'entrée** avec cinq lignes, chacune vers une sous-page : « Toi » (prénom, accord, niveau, exigence de prononciation), « Voix et micro », « Affichage et sons », « Récompenses réelles », « Mon compte et l'app ».
  Chaque ligne rappelle la valeur courante (« Niveau intermédiaire », « Voix britannique »).
  La page de diagnostic du micro reste accessible depuis « Voix et micro ».
- **Apparence** : automatique, clair ou sombre, dans « Affichage et sons ».
  Le choix est propre à l'appareil : il se garde dans `localStorage`, pas dans le profil.
  Il s'applique avant le premier affichage, pour éviter un éclair de la mauvaise couleur ; `theme-color` suit.
- **Indicatif** : la carte ne s'affiche que si le thème « Pilote de chasse » est à bord.
- **Thèmes** : la liste des thèmes actifs quitte les réglages ; une ligne renvoie à l'onglet Thèmes (voir BIZ-046).

## Acceptance criteria

- [ ] Chaque réglage existant se retrouve dans une sous-page ; aucun n'a disparu (liste comparée avant et après, dans la PR).
- [ ] Le bouton retour du navigateur revient à la page d'entrée des réglages.
- [ ] Apparence forcée en sombre sur un téléphone en clair : toute l'app est sombre, dès le premier affichage.
- [ ] Sans le thème « Pilote de chasse » à bord, aucun réglage d'indicatif.
- [ ] Vérifié au format mobile (375 × 667), dans les trois apparences.
- [ ] Doc à jour : `docs/design-system.md`.
