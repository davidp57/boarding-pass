"""Moteur et sessions de base de données (SQLite asynchrone, mode WAL)."""

from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from pathlib import Path

from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

from backend.config import get_settings


class Base(DeclarativeBase):
    """Base déclarative commune à tous les modèles."""


def _build_engine(database_url: str | None = None) -> AsyncEngine:
    url = database_url or get_settings().database_url
    return create_async_engine(
        url,
        echo=False,
        hide_parameters=True,
        connect_args={"check_same_thread": False},
    )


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
        await conn.exec_driver_sql("PRAGMA foreign_keys=ON")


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
