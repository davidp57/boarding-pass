"""Création, désactivation et suppression des comptes ; premier admin."""

import logging
from datetime import timedelta
from typing import Any

from pydantic import TypeAdapter, ValidationError
from sqlalchemy import ColumnElement, delete, func, or_, select, update
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from backend.config import get_settings
from backend.database import get_session, utcnow
from backend.models.profile import Profile
from backend.models.user import Invitation, ResetLink, User, UserRole
from backend.schemas.auth import NewPassword, OneTimeLink, Username
from backend.services.auth import hash_password, new_token
from backend.services.passwords import USERNAME_REFUSED_MESSAGE, is_username

logger = logging.getLogger(__name__)

LAST_ADMIN = "dernier admin du serveur"


class DisabledAccountError(Exception):
    """Un compte désactivé ne reçoit pas de lien de mot de passe : il ouvrirait une session."""


async def create_user(db: AsyncSession, username: str, password: str, role: UserRole) -> User:
    """Crée le compte et son profil par défaut. `username` est déjà validé et en minuscules."""
    user = User(username=username, password_hash=await hash_password(password), role=role)
    db.add(user)
    await db.flush()
    db.add(Profile(user_id=user.id))
    await db.flush()
    return user


def _not_the_last_admin() -> ColumnElement[bool]:
    """Vrai pour un compte qu'on peut retirer sans laisser le serveur sans admin actif.

    Lue dans la requête qui écrit : SQLite n'exécute qu'une écriture à la fois, deux retraits
    simultanés ne peuvent donc pas compter l'un sur l'autre.
    """
    admins = aliased(User)
    active_admins = (
        select(func.count(admins.id))
        .where(admins.role == UserRole.ADMIN, admins.disabled_at.is_(None))
        .scalar_subquery()
    )
    return or_(User.role != UserRole.ADMIN, User.disabled_at.is_not(None), active_admins > 1)


async def renew_sessions(db: AsyncSession, user: User, **values: Any) -> bool:
    """Ferme toutes les sessions du compte, et écrit `values` dans la même requête.

    Renvoie faux si les sessions ont été fermées entre-temps par une autre requête : celle-ci
    s'appuie alors sur une session qui ne vaut plus.
    """
    renewed = await db.execute(
        update(User)
        .where(User.id == user.id, User.session_version == user.session_version)
        .values(session_version=User.session_version + 1, **values)
        .execution_options(synchronize_session=False)
    )
    if renewed.rowcount != 1:  # type: ignore[attr-defined]
        await db.rollback()
        return False
    if "password_hash" in values:
        # Un lien envoyé avant le changement ouvrirait encore le compte
        await _drop_reset_links(db, user.id)
    # Relu avant le commit : après, ce serait peut-être la version d'une autre requête, et le
    # cookie signé avec elle survivrait à la fermeture que celle-ci vient de demander
    await db.refresh(user)
    await db.commit()
    return True


async def hold_admin(db: AsyncSession, admin: User) -> bool:
    """Prend l'écriture si la session de cet admin vaut encore ; faux sinon.

    À appeler avant de créer un lien, dans la même transaction. Un admin écarté pendant sa
    requête ne crée alors rien, ou crée un lien que `_drop_issued_links` retire ensuite.
    """
    held = await db.execute(
        update(User)
        .where(
            User.id == admin.id,
            User.session_version == admin.session_version,
            User.disabled_at.is_(None),
        )
        .values(session_version=User.session_version)
        .execution_options(synchronize_session=False)
    )
    return bool(held.rowcount == 1)  # type: ignore[attr-defined]


async def _drop_reset_links(db: AsyncSession, user_id: int) -> None:
    await db.execute(
        delete(ResetLink).where(ResetLink.user_id == user_id, ResetLink.used_at.is_(None))
    )


async def issue_reset_link(db: AsyncSession, user: User) -> OneTimeLink:
    """Crée un lien de mot de passe pour ce compte ; `DisabledAccountError` s'il est désactivé.

    Un seul lien en cours par compte : le nouveau remplace les précédents non utilisés.
    """
    await _drop_reset_links(db, user.id)
    # Relu maintenant que cette requête tient l'écriture : le compte a pu être désactivé depuis
    await db.refresh(user)
    if user.disabled_at is not None:
        await db.rollback()
        raise DisabledAccountError
    token, token_hash = new_token()
    expires_at = utcnow() + timedelta(hours=get_settings().reset_link_hours)
    db.add(ResetLink(token_hash=token_hash, user_id=user.id, expires_at=expires_at))
    await db.commit()
    return OneTimeLink(token=token, expires_at=expires_at)


async def _drop_issued_links(db: AsyncSession, user_id: int) -> None:
    """Retire les liens qu'un compte écarté pourrait avoir gardés pour revenir.

    Ce sont ses invitations pas encore utilisées et, pour un admin, tous les liens de mot de
    passe en cours : rien ne dit qui les a créés, et un autre admin peut les refaire.
    """
    await db.execute(
        delete(Invitation).where(Invitation.created_by == user_id, Invitation.used_at.is_(None))
    )
    is_admin = select(User.id).where(User.id == user_id, User.role == UserRole.ADMIN).exists()
    await db.execute(delete(ResetLink).where(ResetLink.used_at.is_(None), is_admin))


async def delete_account(db: AsyncSession, user_id: int) -> bool:
    """Supprime le compte ; faux si c'est le dernier admin actif.

    Profil, journal et liens de réinitialisation partent par `ON DELETE CASCADE` ; les
    invitations utilisées restent, sans lui (`SET NULL`). Les liens qu'il a créés et qui
    pourraient encore servir partent avec lui.
    """
    # Avant la suppression, qui efface `created_by` ; annulé si elle est refusée
    await _drop_issued_links(db, user_id)
    deleted = await db.execute(
        delete(User)
        .where(User.id == user_id, _not_the_last_admin())
        .execution_options(synchronize_session=False)
    )
    if deleted.rowcount != 1:  # type: ignore[attr-defined]
        await db.rollback()
        return False
    await db.commit()
    return True


async def disable_account(db: AsyncSession, user_id: int) -> bool:
    """Désactive le compte et ferme ses sessions ; faux si c'est le dernier admin actif.

    Les sessions sont fermées pour de bon : réactiver le compte ne les rouvre pas. Ses liens de
    réinitialisation partent aussi, ils ouvriraient une session, comme ceux qu'il a créés.
    """
    disabled = await db.execute(
        update(User)
        .where(User.id == user_id, _not_the_last_admin())
        .values(
            disabled_at=func.coalesce(User.disabled_at, utcnow()),
            session_version=User.session_version + 1,
        )
        .execution_options(synchronize_session=False)
    )
    if disabled.rowcount != 1:  # type: ignore[attr-defined]
        await db.rollback()
        return False
    await _drop_reset_links(db, user_id)
    await _drop_issued_links(db, user_id)
    await db.commit()
    return True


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
            if is_username(password, username):
                raise RuntimeError(
                    f"ADMIN_USERNAME ou ADMIN_PASSWORD invalide : {USERNAME_REFUSED_MESSAGE}"
                )
            await create_user(db, username, password, UserRole.ADMIN)
            logger.info("Premier admin créé : %s", username)
    except OperationalError as exc:
        raise RuntimeError("Base non migrée : lancer `alembic upgrade head`") from exc
