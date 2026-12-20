"""Schémas du journal d'événements."""

from datetime import datetime
from typing import Annotated, Any
from uuid import UUID

from pydantic import AfterValidator, Field

from backend.schemas.base import ApiModel

# Types d'événements (docs/architecture.md, section Journal d'événements) ;
# la liste suit `EVENT_TYPES` de frontend/src/core/events.ts.
EVENT_TYPES = frozenset(
    {
        "word_said",
        "word_reviewed",
        "quiz_answered",
        "quiz_completed",
        "dialogue_completed",
        "scene_played",
        "challenge_completed",
        "session_completed",
        "reward_claimed",
        # Activités bonus (lot BONUS)
        "sprint_said",
        "sprint_completed",
        "shadowing_completed",
        "couch_completed",
        "chain_completed",
        "chat_completed",
        "quest_completed",
    }
)
MAX_PAYLOAD_BYTES = 4096
MAX_BATCH = 500
MAX_PAGE = 500


def _uuid(value: str) -> str:
    try:
        UUID(value)
    except ValueError:
        raise ValueError("id doit être un UUID") from None
    return value


def _aware_iso(ts: str) -> str:
    try:
        parsed = datetime.fromisoformat(ts)
    except ValueError:
        raise ValueError("ts doit être une date ISO 8601") from None
    if parsed.tzinfo is None:
        raise ValueError("ts doit porter son décalage horaire")
    return ts


class EventIn(ApiModel):
    # Gardé tel quel (pas normalisé) : le client retrouve ses ids dans `accepted`
    id: Annotated[str, Field(max_length=36), AfterValidator(_uuid)]
    # Gardé tel quel : le jour de l'événement se calcule côté client, dans son fuseau
    ts: Annotated[str, Field(max_length=40), AfterValidator(_aware_iso)]
    # Type et taille du payload se vérifient événement par événement (voir `rejected`)
    type: str = Field(max_length=64)
    payload: dict[str, Any]


class EventsBatch(ApiModel):
    events: list[EventIn] = Field(max_length=MAX_BATCH)


class RejectedEvent(ApiModel):
    id: str
    reason: str


class EventsAccepted(ApiModel):
    # Événements présents sur le serveur, reçus maintenant ou avant : le client peut les oublier
    accepted: list[str]
    # Événements refusés (type inconnu, payload trop gros) : les renvoyer ne changera rien
    rejected: list[RejectedEvent]


class EventOut(ApiModel):
    seq: int
    id: str
    ts: str
    type: str
    payload: dict[str, Any]


class EventsPage(ApiModel):
    events: list[EventOut]
    # Curseur à renvoyer dans `after` pour la page suivante
    next_after: int
    has_more: bool
