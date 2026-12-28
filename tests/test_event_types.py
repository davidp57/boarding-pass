"""Le serveur contrôle exactement les types d'événements et les champs que le front produit."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from backend.schemas.events import PAYLOADS

EVENTS_TS = Path(__file__).resolve().parent.parent / "frontend" / "src" / "core" / "events.ts"
SOURCE = EVENTS_TS.read_text(encoding="utf-8")

# Type TypeScript d'un champ → type attendu dans le schéma JSON du modèle Pydantic
JSON_TYPES: dict[str, dict[str, Any]] = {
    "string": {"type": "string"},
    "boolean": {"type": "boolean"},
    "true": {"type": "boolean"},
    "number": {"type": "number"},
    "string[]": {"type": "array", "items": {"type": "string"}},
}


def _frontend_fields(interface: str) -> dict[str, dict[str, Any]]:
    if re.search(rf"export type {interface} = Record<string, never>", SOURCE):
        return {}
    block = re.search(rf"export interface {interface} \{{(.*?)\n\}}", SOURCE, re.S)
    assert block, f"{interface} introuvable dans events.ts"
    fields = re.findall(r"^  (\w+)\??: (.+)$", block.group(1), re.M)
    return {name: JSON_TYPES[type_] for name, type_ in fields}


def _backend_fields(type_: str) -> dict[str, dict[str, Any]]:
    properties = PAYLOADS[type_].model_json_schema().get("properties", {})
    return {
        name: {key: value for key, value in schema.items() if key in ("type", "items")}
        for name, schema in properties.items()
    }


def test_event_types_match_frontend() -> None:
    block = re.search(r"export const EVENT_TYPES = \[(.*?)\] as const", SOURCE, re.S)
    assert block, "EVENT_TYPES introuvable dans events.ts"
    assert set(re.findall(r"'([a-z_]+)'", block.group(1))) == set(PAYLOADS)


def test_payload_fields_match_frontend() -> None:
    block = re.search(r"export interface PayloadByType \{(.*?)\n\}", SOURCE, re.S)
    assert block, "PayloadByType introuvable dans events.ts"
    interfaces = dict(re.findall(r"^  (\w+): (\w+)$", block.group(1), re.M))
    assert set(interfaces) == set(PAYLOADS)
    for type_, interface in interfaces.items():
        assert _backend_fields(type_) == _frontend_fields(interface), type_
