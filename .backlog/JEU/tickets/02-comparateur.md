# TEC-006 — Comparateur de phrases reconnues

Status: ⬜ ready
Type: feature · P1
Files: `frontend/src/core/match.ts`, `frontend/src/core/match.test.ts`

## What to build

`matchUtterance(expected: string, alternatives: string[]): { score: number; ok: boolean; missing: string[] }`

- Normalisation : minuscules, ponctuation retirée, apostrophes typographiques unifiées, contractions dépliées des deux côtés, nombres en lettres.
- Score : longueur de la plus longue sous-séquence commune de mots, divisée par le nombre de mots attendus ; meilleure des alternatives.
- `ok` à partir de 0,7.
- `missing` : les mots attendus absents, pour les surligner.
- Une phrase d'un seul mot demande ce mot exactement (après normalisation).

## Acceptance criteria

- [ ] « I'd like a room » valide « I would like a room ».
- [ ] « like room » ne valide pas « I would like a room » (40 %).
- [ ] La ponctuation et la casse ne changent jamais le score.
