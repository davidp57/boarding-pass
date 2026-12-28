"""Journal d'événements : le serveur stocke et redistribue, il ne calcule rien du jeu."""

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, ForeignKey, Index, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from backend.database import Base, UTCDateTime, utcnow


class Event(Base):
    __tablename__ = "events"
    __table_args__ = (
        # L'idempotence se juge par compte : l'id d'un autre compte ne masque jamais un envoi
        UniqueConstraint("user_id", "id", name="uq_events_user_id_id"),
        Index("ix_events_user_id_seq", "user_id", "seq"),
        # AUTOINCREMENT : un `seq` n'est jamais réutilisé, même après suppression
        {"sqlite_autoincrement": True},
    )

    # Curseur serveur, strictement croissant (SQLite sérialise les écritures)
    seq: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    # UUID créé par le client
    id: Mapped[str] = mapped_column(String(36))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    # Horodatage du client, gardé tel qu'il l'a écrit (avec son décalage horaire)
    ts: Mapped[str] = mapped_column(String(40))
    type: Mapped[str] = mapped_column(String(32))
    payload: Mapped[dict[str, Any]] = mapped_column(JSON)
    received_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
