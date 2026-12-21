# TEC-012 — Schéma des thèmes v2 : niveaux dans un thème

Status: ⬜ ready
Type: tech · P1
Files: `backend/content/schema.py`, `content/theme.schema.json`, `content/themes/*.json`, `frontend/src/content/`, `frontend/src/core/`

## What to build

- `schemaVersion: 2` : le thème garde son identité (id, titre, emoji, tags) et porte un bloc par niveau (`beginner`, `intermediate`, `advanced`), chacun avec ses mots, dialogues, questions de défi, missions et contenus bonus. Un niveau peut manquer.
- Les identifiants de mots et de dialogues restent uniques dans tout le thème, pour que le journal d'événements existant reste valable.
- Les quatre thèmes actuels passent en v2 : leur contenu devient leur niveau débutant, sans perte.
- Validateur, schéma JSON, types générés, loader et `core/` à jour.

## Acceptance criteria

- [ ] Les quatre thèmes passent le validateur en v2.
- [ ] Un journal d'événements existant donne le même état avant et après la migration (test).
