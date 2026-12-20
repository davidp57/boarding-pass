"""Moteur et sessions de base de données (SQLite asynchrone, mode WAL)."""

from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from sqlalchemy import DateTime, Dialect, event
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.types import TypeDecorator

from backend.config import get_settings


class Base(DeclarativeBase):
    """Base déclarative commune à tous les modèles."""


def utcnow() -> datetime:
    """Instant présent, en UTC et avec fuseau."""
    return datetime.now(UTC)


class UTCDateTime(TypeDecorator[datetime]):
    """Date-heure stockée en UTC sans fuseau (SQLite n'en garde pas), relue avec fuseau UTC."""

    impl = DateTime
    cache_ok = True

    def process_bind_param(self, value: datetime | None, dialect: Dialect) -> datetime | None:
        if value is None:
            return None
        if value.tzinfo is None:
            raise ValueError("date-heure sans fuseau refusée")
        return value.astimezone(UTC).replace(tzinfo=None)

    def process_result_value(self, value: Any, dialect: Dialect) -> datetime | None:
        if value is None:
            return None
        assert isinstance(value, datetime)
        return value.replace(tzinfo=UTC)


def _enable_foreign_keys(dbapi_connection: Any, _record: Any) -> None:
    # PRAGMA propre à chaque connexion : sans lui, SQLite ignore les clés étrangères
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


def _build_engine(database_url: str | None = None) -> AsyncEngine:
    url = database_url or get_settings().database_url
    engine = create_async_engine(
        url,
        echo=False,
        hide_parameters=True,
        connect_args={"check_same_thread": False},
    )
    event.listen(engine.sync_engine, "connect", _enable_foreign_keys)
    return engine


_engine = _build_engine()
_async_session_factory = async_sessionmaker(
    _engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


def ensure_database_dir() -> None:
    """Crée le dossier qui contient le fichier SQLite s'il manque."""
    database = make_url(get_settings().database_url).database
    if database and database != ":memory:":
        Path(database).parent.mkdir(parents=True, exist_ok=True)


async def init_db() -> None:
    """Crée le dossier de la base puis règle les PRAGMA SQLite. Appelée au démarrage.

    Les tables sont créées par les migrations Alembic, jamais ici.
    """
    ensure_database_dir()
    async with _engine.begin() as conn:
        await conn.exec_driver_sql("PRAGMA journal_mode=WAL")


@asynccontextmanager
async def get_session() -> AsyncGenerator[AsyncSession]:
    """Session de base de données : commit à la sortie, rollback sur erreur."""
    async with _async_session_factory() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise


async def get_db() -> AsyncGenerator[AsyncSession]:
    """Dépendance FastAPI qui fournit une session."""
    async with get_session() as session:
        yield session
