"""Patrouilles : le vrai fichier passe, chaque règle a son cas d'échec."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from backend.content.flights import flights_json_schema
from backend.content.validate import validate_paths

CONTENT = Path(__file__).resolve().parent.parent / "content"


def _flights(*flights: dict[str, Any], default: str = "archer") -> dict[str, Any]:
    return {"schemaVersion": 1, "default": default, "flights": list(flights)}


ARCHER = {"id": "archer", "name": "Archer"}


def _problems(tmp_path: Path, data: dict[str, Any]) -> list[str]:
    file = tmp_path / "flights.json"
    file.write_text(json.dumps(data), encoding="utf-8")
    return [problem.removeprefix(f"{file}: ") for problem in validate_paths([file])]


def test_real_file_is_valid_and_keeps_the_order_of_the_site() -> None:
    file = CONTENT / "flights.json"
    assert validate_paths([file]) == []
    data = json.loads(file.read_text(encoding="utf-8"))
    assert data["default"] == "ninja"
    assert [flight["name"] for flight in data["flights"]] == [
        *("Archer", "Arctic", "Astro", "Nickel", "Nitro"),
        *("Ninja", "Pinder", "Bengal", "Blade", "Gordon"),
    ]


@pytest.mark.parametrize(
    ("data", "path", "excerpt"),
    [
        (_flights(ARCHER, default="ninja"), "default", "absente"),
        (_flights(ARCHER, {**ARCHER, "name": "Blade"}), "flights[1].id", "en double"),
        (_flights(ARCHER, {**ARCHER, "id": "b"}), "flights[1].name", "désigne déjà"),
        (
            _flights(ARCHER, {"id": "b", "name": "Blade", "homophones": ["archer"]}),
            "flights[1].homophones[0]",
            "désigne déjà",
        ),
        (_flights({"id": "archer", "name": "Archer One"}), "flights[0].name", "pattern"),
        (_flights({**ARCHER, "say": "{callsign}"}), "flights[0].say", "pattern"),
        (_flights({**ARCHER, "color": "red"}), "flights[0].color", "Extra inputs"),
    ],
)
def test_invalid_flights(tmp_path: Path, data: dict[str, Any], path: str, excerpt: str) -> None:
    problems = _problems(tmp_path, data)
    assert any(p.startswith(f"{path}: ") and excerpt in p for p in problems), problems


def test_json_schema_is_up_to_date() -> None:
    committed = json.loads((CONTENT / "flights.schema.json").read_text(encoding="utf-8"))
    assert committed == flights_json_schema(), (
        "Schéma périmé : lancer `python scripts/export_theme_schema.py`"
    )
