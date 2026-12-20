"""Valide les thèmes : `python -m backend.content.validate content/themes/`.

Chaque problème s'affiche sous la forme `fichier: chemin.du[0].champ: message`.
Le code de sortie vaut 1 s'il y a au moins un problème.
"""

from __future__ import annotations

import json
import sys
from collections.abc import Sequence
from pathlib import Path

from pydantic import ValidationError

from backend.content.schema import Theme


def _path(loc: Sequence[int | str]) -> str:
    path = ""
    for part in loc:
        if isinstance(part, int):
            path += f"[{part}]"
        else:
            path += f".{part}" if path else part
    return path or "(racine)"


def validate_file(file: Path) -> list[str]:
    """Problèmes d'un fichier de thème, chacun préfixé du fichier et du chemin du champ."""
    try:
        data = json.loads(file.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        return [f"{file}: JSON illisible : {exc}"]
    try:
        theme = Theme.model_validate(data)
    except ValidationError as exc:
        problems: list[str] = []
        for error in exc.errors():
            issues = (error.get("ctx") or {}).get("issues")
            if error["type"] == "theme_rules" and issues:
                problems.extend(f"{file}: {path}: {msg}" for path, msg in issues)
            else:
                problems.append(f"{file}: {_path(error['loc'])}: {error['msg']}")
        return problems
    if theme.id != file.stem:
        return [f"{file}: id: « {theme.id} » ne correspond pas au nom du fichier « {file.stem} »"]
    return []


def validate_paths(paths: Sequence[Path]) -> list[str]:
    """Valide des fichiers ou des dossiers de thèmes (`*.json`)."""
    files: list[Path] = []
    for path in paths:
        files.extend(sorted(path.glob("*.json")) if path.is_dir() else [path])
    if not files:
        return [f"aucun thème trouvé dans {', '.join(map(str, paths))}"]
    return [problem for file in files for problem in validate_file(file)]


def main(argv: Sequence[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else list(argv)
    paths = [Path(arg) for arg in args] or [Path("content/themes")]
    problems = validate_paths(paths)
    for problem in problems:
        print(problem, file=sys.stderr)
    if problems:
        print(f"{len(problems)} problème(s) dans les thèmes.", file=sys.stderr)
        return 1
    print("Thèmes valides.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
