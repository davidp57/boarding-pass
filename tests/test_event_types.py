"""Le serveur accepte exactement les types d'événements que le front produit."""

from __future__ import annotations

import re
from pathlib import Path

from backend.schemas.events import EVENT_TYPES

EVENTS_TS = Path(__file__).resolve().parent.parent / "frontend" / "src" / "core" / "events.ts"


def test_event_types_match_frontend() -> None:
    source = EVENTS_TS.read_text(encoding="utf-8")
    block = re.search(r"export const EVENT_TYPES = \[(.*?)\] as const", source, re.S)
    assert block, "EVENT_TYPES introuvable dans events.ts"
    assert set(re.findall(r"'([a-z_]+)'", block.group(1))) == EVENT_TYPES
