"""Exporte le JSON Schema d'un thème dans `content/theme.schema.json`.

Le front en génère ses types TypeScript (`npm run gen:types`).
À relancer après toute modification de `backend/content/schema.py` :
un test échoue tant que le fichier commité ne suit pas le modèle.
"""

from __future__ import annotations

import json
from pathlib import Path

from backend.content.schema import Theme

SCHEMA_FILE = Path(__file__).resolve().parent.parent / "content" / "theme.schema.json"


def main() -> None:
    schema = Theme.model_json_schema(by_alias=True)
    SCHEMA_FILE.write_text(
        json.dumps(schema, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n"
    )
    print(f"Schéma écrit dans {SCHEMA_FILE}")


if __name__ == "__main__":
    main()
