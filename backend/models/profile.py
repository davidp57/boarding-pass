"""Profil de l'apprenant : un par compte, en dernier qui écrit gagne."""

from datetime import UTC, datetime
from typing import Any

from sqlalchemy import JSON, Boolean, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from backend.database import Base, UTCDateTime

# `updated_at` d'un profil jamais modifié : toute modification d'un appareil l'emporte,
# même avec une horloge en retard sur le serveur
NEVER_UPDATED = datetime(1970, 1, 1, tzinfo=UTC)


class Profile(Base):
    __tablename__ = "profiles"

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    display_name: Mapped[str] = mapped_column(String(40), default="")
    timezone: Mapped[str] = mapped_column(String(64), default="Europe/Paris")
    level: Mapped[str] = mapped_column(String(16), default="beginner")
    active_themes: Mapped[list[str]] = mapped_column(JSON, default=list)
    voice: Mapped[str] = mapped_column(String(8), default="en-US")
    slow_speech: Mapped[bool] = mapped_column(Boolean, default=False)
    # Accorde les titres et les traductions : `f`, `m` ou `neutre`
    gender: Mapped[str] = mapped_column(String(8), default="neutre")
    sounds_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    # Exigence de prononciation : `auto` (selon le niveau), `lenient`, `normal` ou `strict`
    pronunciation: Mapped[str] = mapped_column(String(8), default="auto")
    # Thèmes montés au-dessus du niveau du profil : {"kdramas": "intermediate"}
    theme_levels: Mapped[dict[str, str]] = mapped_column(JSON, default=dict)
    # Propositions de monter de niveau refusées : "kdramas:beginner" (<thème>:<niveau maîtrisé>)
    dismissed_level_ups: Mapped[list[str]] = mapped_column(JSON, default=list)
    # Patrouille de `content/flights.json` dont l'apprenant porte l'indicatif ; nul : pas choisie
    callsign: Mapped[str | None] = mapped_column(String(64), default=None)
    # Récompenses réelles : [{"id": "...", "label": "...", "xp": 1000}]
    rewards: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=NEVER_UPDATED)
