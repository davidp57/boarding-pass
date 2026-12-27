"""Dépendances communes : session courante, rôle admin, cookie de session."""

from datetime import datetime, timedelta
from typing import Annotated

from fastapi import Depends, HTTPException, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from backend.config import get_settings
from backend.database import get_db, utcnow
from backend.models.user import User, UserRole
from backend.services.auth import (
    SECURE_SESSION_COOKIE,
    SESSION_COOKIE,
    create_session_token,
    decode_session_token,
    session_cookie_name,
)

DbSession = Annotated[AsyncSession, Depends(get_db)]


def set_session_cookie(response: Response, user: User) -> None:
    settings = get_settings()
    response.set_cookie(
        key=session_cookie_name(),
        value=create_session_token(user),
        max_age=settings.session_days * 86400,
        path="/",
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
    )


def _delete_cookie(response: Response, name: str) -> None:
    response.delete_cookie(
        key=name,
        path="/",
        httponly=True,
        secure=get_settings().cookie_secure,
        samesite="lax",
    )


def open_session(response: Response, user: User) -> None:
    """Pose le cookie d'une nouvelle connexion, et retire celui d'avant sous l'ancien nom.

    Resté là, il rouvrirait le compte précédent de l'appareil à la fin de cette session.
    """
    set_session_cookie(response, user)
    if get_settings().cookie_secure:
        _delete_cookie(response, SESSION_COOKIE)


def clear_session_cookie(response: Response) -> None:
    """Efface le cookie sous ses deux noms : l'ancien, oublié, rouvrirait la session."""
    _delete_cookie(response, session_cookie_name())
    if get_settings().cookie_secure:
        _delete_cookie(response, SESSION_COOKIE)


def unauthorized() -> HTTPException:
    return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="session invalide")


async def _session_user(
    request: Request, name: str, db: AsyncSession
) -> tuple[User, datetime] | None:
    """Compte et fin de la session que porte ce cookie, ou None si elle ne vaut plus."""
    token = request.cookies.get(name)
    claims = decode_session_token(token) if token else None
    if claims is None:
        return None
    # Un autre sous-domaine peut poser un cookie `bp_session`. Ce nom n'accepte donc que les
    # sessions d'avant `__Host-` : la dernière expire 90 jours après la mise à jour du serveur,
    # et ce repli peut alors disparaître.
    if claims.host_only and name != SECURE_SESSION_COOKIE:
        return None
    user = await db.get(User, claims.user_id)
    if user is None or user.session_version != claims.version or user.disabled_at is not None:
        return None
    return user, claims.expires_at


async def get_current_user(request: Request, response: Response, db: DbSession) -> User:
    """Compte de la session ; 401 si le cookie manque, est altéré, expiré ou révoqué.

    Renouvelle le cookie quand il lui reste moins de `session_renew_below_days` jours. Une session
    ouverte sous l'ancien nom du cookie est renouvelée tout de suite, sous le nouveau. L'ancien
    reste sur l'appareil : elle tient encore après un retour à la version précédente du serveur.
    """
    name = session_cookie_name()
    session = await _session_user(request, name, db)
    if session is None and name != SESSION_COOKIE:
        session = await _session_user(request, SESSION_COOKIE, db)
        renew = True
    else:
        renew_below = timedelta(days=get_settings().session_renew_below_days)
        renew = session is not None and session[1] - utcnow() < renew_below
    if session is None:
        raise unauthorized()
    user, _ = session
    if renew:
        set_session_cookie(response, user)
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


async def require_admin(user: CurrentUser) -> User:
    if user.role != UserRole.ADMIN:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="réservé aux admins")
    return user


AdminUser = Annotated[User, Depends(require_admin)]


async def read_body(request: Request, max_bytes: int, too_large: str) -> bytes:
    """Lit le corps sans dépasser `max_bytes` : un envoi trop gros est coupé en route (413)."""
    declared = request.headers.get("content-length")
    if declared is not None and declared.isdigit() and int(declared) > max_bytes:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, too_large)
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > max_bytes:
            raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, too_large)
    return bytes(body)
