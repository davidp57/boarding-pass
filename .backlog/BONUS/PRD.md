# Lot BONUS — Six activités orales en plus

Status: ⬜ ready
Branch: feature/bonus → develop

## Problem Statement

Les activités du MVP couvrent l'essentiel.
Pour garder l'envie sur la durée, il faut de la variété et du jeu : du chrono, de l'imitation, des activités qui se jouent à deux, des formes empruntées au jeu vidéo.

## Solution

- **BIZ-011** — Phrase la plus rapide.
- **BIZ-012** — Shadowing.
- **BIZ-013** — Mission canapé.
- **BIZ-014** — Chaîne question-réponse.
- **BIZ-015** — Chat de jeu.
- **BIZ-016** — Dialogue de RPG.

Chaque activité produit des événements du journal et rapporte de l'XP selon la même règle anti-farming.
Les nouvelles formes de contenu (scénarios de chat, dialogues à embranchements) étendent le schéma de TEC-003 et montent `schemaVersion` si besoin.

## Testing Decisions

Vitest sur la logique de chaque activité (chrono, enchaînement, parcours des embranchements) ; la reconnaissance vocale est simulée.

## Out of Scope

Un vrai chat entre utilisateurs : idée notée, sans engagement.
