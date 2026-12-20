# BIZ-016 — Dialogue de RPG

Status: ⬜ ready
Type: feature · P2

## What to build

Un personnage non joueur parle ; trois répliques possibles s'affichent façon roue de dialogue.
L'apprenante en dit une à voix haute ; le micro reconnaît laquelle et l'histoire bifurque.
S'appuie sur les `choices` du schéma et le moteur `scene.ts` de BIZ-004.
Une première quête courte dans le thème Diablo 4, une autre dans le thème Voyage.

## Acceptance criteria

- [ ] Le micro départage les trois répliques ; en cas de doute, il propose les deux plus proches.
- [ ] Chaque branche mène à une fin.
