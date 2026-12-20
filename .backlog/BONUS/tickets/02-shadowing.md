# BIZ-012 — Shadowing

Status: ✅ done
Type: feature · P3

## What to build

L'app lit une phrase ; l'apprenante la répète en même temps, d'abord en vitesse lente puis normale ; puis elle la dit seule au micro.
Travaille le rythme et l'accent.

## Acceptance criteria

- [x] Les trois passages s'enchaînent sans toucher l'écran, hors bouton micro final.

## Avancement

Fondations faites (branche des fondations BONUS) :
- `core/bonus/shadowing.ts` : passages `slow` → `normal` → `solo`, seul le dernier attend un geste.
- Événement `shadowing_completed` (passage final), +5 XP par phrase réussie et par jour.

Écran fait (`activities/bonus/ShadowingRound.vue`) : passages lent et normal enchaînés seuls, micro au dernier.
