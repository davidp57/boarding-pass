"""Journal d'événements : envoi idempotent, lecture depuis un curseur."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.dialects.sqlite import insert

from backend.api.deps import CurrentUser, DbSession
from backend.config import get_settings
from backend.models.event import Event
from backend.schemas.events import (
    MAX_PAGE,
    EventOut,
    EventsAccepted,
    EventsBatch,
    EventsPage,
    RejectedEvent,
    payload_error,
)
from backend.services.rate_limit import events_limiter

router = APIRouter(prefix="/events", tags=["events"])


def _limit_rate(user: CurrentUser) -> None:
    """Compte chaque envoi du compte, même refusé en 422, sauf un corps qui n'est pas du JSON."""
    wait = events_limiter.acquire(user.id, get_settings().events_per_minute)
    if wait:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "trop de requêtes, réessaie dans un instant",
            headers={"Retry-After": str(wait)},
        )


@router.post("", dependencies=[Depends(_limit_rate)])
async def post_events(body: EventsBatch, user: CurrentUser, db: DbSession) -> EventsAccepted:
    """Stocke un lot d'événements. Un `id` déjà reçu pour ce compte est ignoré.

    Un journal plein refuse la requête entière (507), jamais par `rejected` : le client retire
    de son appareil ce que `rejected` contient, et perdrait sa progression.
    """
    rows: dict[str, dict[str, object]] = {}
    rejected: list[RejectedEvent] = []
    for event in body.events:
        event_id = event.id
        reason = payload_error(event.type, event.payload)
        if reason is not None:
            rejected.append(RejectedEvent(id=event_id, reason=reason))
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
        inserted = await db.execute(
            insert(Event)
            .values(list(rows.values()))
            .on_conflict_do_nothing(index_elements=["user_id", "id"])
        )
        # Compté après l'écriture, dans sa transaction : deux envois simultanés ne passent pas
        # tous les deux. Un lot sans rien de nouveau est accepté, même quand le journal est plein.
        if inserted.rowcount > 0:  # type: ignore[attr-defined]
            total = await db.scalar(
                select(func.count()).select_from(Event).where(Event.user_id == user.id)
            )
            if (total or 0) > get_settings().events_max_per_user:
                await db.rollback()
                raise HTTPException(status.HTTP_507_INSUFFICIENT_STORAGE, "journal plein")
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
