# TEC-003 — Schéma des thèmes et validation

Status: ⬜ ready
Type: feature · P1
Files: `backend/content/schema.py`, `scripts/export_theme_schema.py`, `frontend/src/types/`, `tests/test_themes.py`, `content/themes/`

## What to build

- Modèle Pydantic `Theme` selon [docs/architecture.md](../../../docs/architecture.md#schéma-dun-thème) : `schemaVersion`, `id`, `title`, `emoji`, `level`, `tags`, `words`, `dialogues` (avec `choices` optionnels sur une ligne), `challenge`, `missions`.
- Contrôles au-delà des types : identifiants uniques dans un thème, trous `[mot]` bien formés, rôles des lignes déclarés, un seul rôle `learner`, groupes d'accord `{m|f|n}` bien formés (trois formes, accolades équilibrées, absents de l'anglais), cibles de `choices` existantes, pas de boucle sans issue.
- Script qui exporte le JSON Schema, puis génère les types TypeScript (`json-schema-to-typescript`) ; la génération tourne au build du front.
- Test pytest qui valide chaque fichier de `content/themes/` et affiche le chemin du champ fautif.
- Le front charge les thèmes par `import.meta.glob('content/themes/*.json')` : ajouter un fichier suffit.

## Acceptance criteria

- [ ] Un thème invalide fait échouer la CI avec un message qui nomme le fichier et le champ.
- [ ] Ajouter un fichier valide le fait apparaître dans l'app sans changer de code.
- [ ] Les types TypeScript sont générés, jamais écrits à la main.
