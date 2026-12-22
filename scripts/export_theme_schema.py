"""Exporte les JSON Schemas du contenu : thème et dictionnaire.

Ils vont dans `content/theme.schema.json` et `content/vocabulary.schema.json` ;
le front en génère ses types TypeScript (`npm run gen:types`).
À relancer après toute modification de `backend/content/schema.py` ou
`backend/content/vocabulary.py` : un test échoue tant qu'un fichier commité ne suit pas son modèle.
"""

from __future__ import annotations

import json
from pathlib import Path

from backend.content.schema import theme_json_schema
from backend.content.vocabulary import vocabulary_json_schema

CONTENT_DIR = Path(__file__).resolve().parent.parent / "content"


def main() -> None:
    for name, schema in (
        ("theme.schema.json", theme_json_schema()),
        ("vocabulary.schema.json", vocabulary_json_schema()),
    ):
        file = CONTENT_DIR / name
        file.write_text(
            json.dumps(schema, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n"
        )
        print(f"Schéma écrit dans {file}")


if __name__ == "__main__":
    main()
