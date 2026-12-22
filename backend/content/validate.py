"""Valide le contenu : `python -m backend.content.validate content/themes/ content/vocabulary.json`.

Un fichier nommé `vocabulary.json` se lit comme le dictionnaire, `flights.json` comme la liste des
patrouilles, tout autre comme un thème.
Sans argument, tout le contenu est validé.
Chaque problème s'affiche sous la forme `fichier: chemin.du[0].champ: message`.
Le code de sortie vaut 1 s'il y a au moins un problème.
"""

from __future__ import annotations

import json
import sys
from collections.abc import Sequence
from pathlib import Path

from pydantic import BaseModel, ValidationError

from backend.content.flights import Flights
from backend.content.schema import Theme
from backend.content.vocabulary import DICTIONARY_ID, Vocabulary, theme_collisions

THEMES_DIR = Path("content/themes")
VOCABULARY_FILE = Path("content/vocabulary.json")
FLIGHTS_FILE = Path("content/flights.json")


def _path(loc: Sequence[int | str]) -> str:
    path = ""
    for part in loc:
        if isinstance(part, int):
            path += f"[{part}]"
        else:
            path += f".{part}" if path else part
    return path or "(racine)"


def _load[M: BaseModel](file: Path, model: type[M]) -> tuple[M | None, list[str]]:
    """Lit un fichier selon son modèle ; rend le contenu, ou ses problèmes."""
    try:
        data = json.loads(file.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        return None, [f"{file}: JSON illisible : {exc}"]
    try:
        return model.model_validate(data), []
    except ValidationError as exc:
        problems: list[str] = []
        for error in exc.errors():
            issues = (error.get("ctx") or {}).get("issues")
            if error["type"] == "content_rules" and issues:
                problems.extend(f"{file}: {path}: {msg}" for path, msg in issues)
            else:
                problems.append(f"{file}: {_path(error['loc'])}: {error['msg']}")
        return None, problems


def validate_file(file: Path) -> list[str]:
    """Problèmes d'un fichier de thème, chacun préfixé du fichier et du chemin du champ."""
    theme, problems = _load(file, Theme)
    if theme is None:
        return problems
    if theme.id != file.stem:
        return [f"{file}: id: « {theme.id} » ne correspond pas au nom du fichier « {file.stem} »"]
    if theme.id == DICTIONARY_ID:
        return [f"{file}: id: « {DICTIONARY_ID} » est réservé aux mots du dictionnaire"]
    return []


def _theme_word_ids(themes_dir: Path) -> dict[str, str]:
    """Identifiants des mots des thèmes lisibles, avec leur thème."""
    ids: dict[str, str] = {}
    for file in sorted(themes_dir.glob("*.json")):
        # Un thème mal formé se signale quand on le valide lui-même, pas ici
        theme, _ = _load(file, Theme)
        if theme is not None:
            ids.update(
                (word.id, theme.id) for _, level in theme.present_levels() for word in level.words
            )
    return ids


def validate_vocabulary(file: Path, themes_dir: Path | None = None) -> list[str]:
    """Problèmes du dictionnaire ; les thèmes voisins (`themes/`) servent aux collisions."""
    vocabulary, problems = _load(file, Vocabulary)
    if vocabulary is None:
        return problems
    theme_ids = _theme_word_ids(themes_dir or file.parent / "themes")
    return [f"{file}: {path}: {msg}" for path, msg in theme_collisions(vocabulary, theme_ids)]


def _validate(file: Path) -> list[str]:
    if file.name == VOCABULARY_FILE.name:
        return validate_vocabulary(file)
    if file.name == FLIGHTS_FILE.name:
        return _load(file, Flights)[1]
    return validate_file(file)


def validate_paths(paths: Sequence[Path]) -> list[str]:
    """Valide des fichiers, ou des dossiers de thèmes (`*.json`)."""
    files: list[Path] = []
    for path in paths:
        files.extend(sorted(path.glob("*.json")) if path.is_dir() else [path])
    if not files:
        return [f"aucun thème trouvé dans {', '.join(map(str, paths))}"]
    return [problem for file in files for problem in _validate(file)]


def main(argv: Sequence[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else list(argv)
    paths = [Path(arg) for arg in args] or [THEMES_DIR, VOCABULARY_FILE, FLIGHTS_FILE]
    problems = validate_paths(paths)
    for problem in problems:
        print(problem, file=sys.stderr)
    if problems:
        print(f"{len(problems)} problème(s) dans le contenu.", file=sys.stderr)
        return 1
    print("Contenu valide.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
