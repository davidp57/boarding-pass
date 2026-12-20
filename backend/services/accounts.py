"""Création des comptes et du premier admin."""

import logging

from pydantic import TypeAdapter, ValidationError
from sqlalchemy import func, select
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import AsyncSession

from backend.config import get_settings
from backend.database import get_session
from backend.models.profile import Profile
from backend.models.user import User, UserRole
from backend.schemas.auth import NewPassword, Username
from backend.services.auth import hash_password

logger = logging.getLogger(__name__)


async def create_user(db: AsyncSession, username: str, password: str, role: UserRole) -> User:
    """Crée le compte et son profil par défaut. `username` est déjà validé et en minuscules."""
    user = User(username=username, password_hash=await hash_password(password), role=role)
    db.add(user)
    await db.flush()
    db.add(Profile(user_id=user.id))
    await db.flush()
    return user


async def ensure_first_admin() -> None:
    """Crée l'admin décrit par `ADMIN_USERNAME` et `ADMIN_PASSWORD` si la base n'a aucun compte."""
    settings = get_settings()
    try:
        async with get_session() as db:
            if await db.scalar(select(func.count()).select_from(User)):
                return
            if not settings.admin_username or not settings.admin_password:
                logger.warning(
                    "Aucun compte en base : définir ADMIN_USERNAME et ADMIN_PASSWORD "
                    "pour créer le premier admin au démarrage"
                )
                return
            try:
                username = TypeAdapter(Username).validate_python(settings.admin_username)
                password = TypeAdapter(NewPassword).validate_python(settings.admin_password)
            except ValidationError as exc:
                # Sans la valeur reçue ni l'exception d'origine : le mot de passe resterait
                # dans les journaux de démarrage
                reasons = "; ".join(str(e["msg"]) for e in exc.errors(include_input=False))
                raise RuntimeError(
                    f"ADMIN_USERNAME ou ADMIN_PASSWORD invalide : {reasons}"
                ) from None
            await create_user(db, username, password, UserRole.ADMIN)
            logger.info("Premier admin créé : %s", username)
    except OperationalError as exc:
        raise RuntimeError("Base non migrée : lancer `alembic upgrade head`") from exc
