"""Environnement Alembic : SQLAlchemy asynchrone."""

import asyncio
import pkgutil
from importlib import import_module
from logging.config import fileConfig
from typing import Any

from alembic import context
from sqlalchemy import pool
from sqlalchemy.ext.asyncio import async_engine_from_config

import backend.models
from backend.database import Base, UTCDateTime, ensure_database_dir

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# Enregistre tous les modèles sur Base.metadata. Découverte automatique : un module
# oublié dans une liste ferait proposer la suppression de ses tables par autogenerate.
for _module_info in pkgutil.iter_modules(backend.models.__path__):
    import_module(f"{backend.models.__name__}.{_module_info.name}")

target_metadata = Base.metadata


def _render_item(type_: str, obj: Any, autogen_context: Any) -> str | bool:
    """Écrit `UTCDateTime` comme un `sa.DateTime()` : une migration ne dépend pas du code."""
    if type_ == "type" and isinstance(obj, UTCDateTime):
        return "sa.DateTime()"
    return False


def _get_url() -> str:
    from backend.config import get_settings

    return get_settings().database_url


def run_migrations_offline() -> None:
    context.configure(
        url=_get_url(),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        render_item=_render_item,
        render_as_batch=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection: Any) -> None:
    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        render_item=_render_item,
        render_as_batch=True,
    )
    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    ensure_database_dir()
    cfg = config.get_section(config.config_ini_section) or {}
    cfg["sqlalchemy.url"] = _get_url()
    connectable = async_engine_from_config(cfg, prefix="sqlalchemy.", poolclass=pool.NullPool)
    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)
    await connectable.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    asyncio.run(run_async_migrations())
