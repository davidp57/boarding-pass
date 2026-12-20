"""Journal d'événements : envoi idempotent, lecture depuis un curseur."""

import json
from typing import Annotated

from fastapi import APIRouter, Query
from sqlalchemy import select
from sqlalchemy.dialects.sqlite import insert

from backend.api.deps import CurrentUser, DbSession
from backend.models.event import Event
from backend.schemas.events import (
    EVENT_TYPES,
    MAX_PAGE,
    MAX_PAYLOAD_BYTES,
    EventOut,
    EventsAccepted,
    EventsBatch,
    EventsPage,
    RejectedEvent,
)

router = APIRouter(prefix="/events", tags=["events"])


def _payload_size(payload: object) -> int:
    return len(json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode())


@router.post("")
async def post_events(body: EventsBatch, user: CurrentUser, db: DbSession) -> EventsAccepted:
    """Stocke un lot d'événements. Un `id` déjà reçu pour ce compte est ignoré."""
    rows: dict[str, dict[str, object]] = {}
    rejected: list[RejectedEvent] = []
    for event in body.events:
        event_id = str(event.id)
        if event.type not in EVENT_TYPES:
            rejected.append(RejectedEvent(id=event_id, reason="type inconnu"))
        elif _payload_size(event.payload) > MAX_PAYLOAD_BYTES:
            rejected.append(RejectedEvent(id=event_id, reason="payload trop gros"))
        else:
            # Un id présent deux fois dans le lot n'est gardé qu'une fois
            rows.setdefault(
                event_id,
                {
                    "id": event_id,
                    "user_id": user.id,
                    "ts": event.ts,
                    "type": event.type,
                    "payload": event.payload,
                },
            )
    if rows:
        await db.execute(
            insert(Event)
            .values(list(rows.values()))
            .on_conflict_do_nothing(index_elements=["user_id", "id"])
        )
        await db.commit()
    return EventsAccepted(accepted=list(rows), rejected=rejected)


@router.get("")
async def get_events(
    user: CurrentUser,
    db: DbSession,
    after: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE)] = 200,
) -> EventsPage:
    """Événements du compte dont le `seq` dépasse `after`, dans l'ordre d'arrivée."""
    found = list(
        await db.scalars(
            select(Event)
            .where(Event.user_id == user.id, Event.seq > after)
            .order_by(Event.seq)
            .limit(limit + 1)
        )
    )
    page = found[:limit]
    return EventsPage(
        events=[EventOut.model_validate(e, from_attributes=True) for e in page],
        next_after=page[-1].seq if page else after,
        has_more=len(found) > limit,
    )
