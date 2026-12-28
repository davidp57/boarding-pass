# Lot JEU — Activités, gamification et séance de 10 minutes

Status: 🧑 waiting-human
Branch: feature/jeu → develop

## Problem Statement

Le socle est en place, mais il n'y a rien à jouer.
Ce lot livre le MVP : une apprenante fait une séance de 10 minutes de bout en bout sur Chrome Android, en parlant à chaque étape, et sa progression la motive.

## Solution

- **TEC-005** — Services voix : synthèse et reconnaissance, repli « Je l'ai dit ».
- **TEC-006** — Comparateur de phrases reconnues.
- **TEC-007** — `computeState` : XP, niveaux, série, joker, Leitner, missions, badges, récompenses.
- **BIZ-003** — Activités Mots et Quiz d'écoute.
- **BIZ-004** — Dialogue à trous et Joue la scène.
- **BIZ-005** — Défi à deux et Fiche conversation.
- **BIZ-006** — Séance de 10 minutes et bilan.
- **BIZ-007** — Écrans Accueil, Thèmes, Progrès et récompenses réelles.

## User Stories

1. J'écoute chaque mot et chaque phrase, en vitesse normale ou lente.
2. Je dis un mot ou une phrase au micro, et l'app me dit si c'est bon.
3. Sans micro, je clique « Je l'ai dit » et je continue.
4. Je lance une séance de 10 minutes qui enchaîne révisions, nouveautés et une activité orale, puis me montre un bilan.
5. Je vois mon XP, mon niveau, ma série, mes missions et mes tampons, même après un rechargement ou sur un autre appareil.
6. Mon partenaire me pose les questions du défi à deux et valide mes réponses.
7. Je débloque les récompenses réelles que nous avons fixées ensemble.

## Implementation Decisions

Voir [docs/architecture.md](../../docs/architecture.md) : gamification, répétition espacée, vérification vocale, séance.
Toute la logique de jeu est en TypeScript pur dans `frontend/src/core/`, sans dépendance à Vue ni au navigateur.

## Testing Decisions

- Vitest sur `computeState` : anti-farming, passage de niveau, série avec et sans joker, changement de semaine, fuseau horaire, Leitner, missions déterministes, badges.
- Vitest sur le comparateur : contractions, ponctuation, ordre des mots, seuil, alternatives.
- Vitest sur la composition de séance.
- Playwright : une séance complète avec la reconnaissance simulée, puis avec le repli « Je l'ai dit ».

## Out of Scope

- Les thèmes autres que Voyage (lot CONTENU).
- Les activités bonus (lot BONUS).

## Critères d'acceptation du MVP

- [ ] Sur Chrome Android, une séance de 10 minutes se fait de bout en bout, en parlant à chaque étape.
  Vérifié en émulation Pixel 7 (Playwright, reconnaissance simulée) ; reste à faire sur un vrai téléphone.
- [ ] Le micro valide une phrase correctement dite ; le repli « Je l'ai dit » fonctionne sans micro.
  Le repli est vérifié de bout en bout (Playwright) et le comparateur par ses tests ; reste le vrai micro sur téléphone.
- [x] XP, niveau, série, missions et badges se mettent à jour et survivent à un rechargement.
- [x] Ajouter un thème = ajouter un fichier de contenu valide.
- [x] `docker compose up` sert l'app en production (image démarrée et interrogée par la CI, job `docker-smoke`).
