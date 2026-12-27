"""Dépendances communes : session courante, rôle admin, cookie de session."""

from datetime import timedelta
from typing import Annotated

from fastapi import Depends, HTTPException, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from backend.config import get_settings
from backend.database import get_db, utcnow
from backend.models.user import User, UserRole
from backend.services.auth import SESSION_COOKIE, create_session_token, decode_session_token

DbSession = Annotated[AsyncSession, Depends(get_db)]


def set_session_cookie(response: Response, user: User) -> None:
    settings = get_settings()
    response.set_cookie(
        key=SESSION_COOKIE,
        value=create_session_token(user),
        max_age=settings.session_days * 86400,
        path="/",
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
    )


def clear_session_cookie(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(
        key=SESSION_COOKIE,
        path="/",
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
    )


def unauthorized() -> HTTPException:
    return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="session invalide")


async def get_current_user(request: Request, response: Response, db: DbSession) -> User:
    """Compte de la session ; 401 si le cookie manque, est altéré, expiré ou révoqué.

    Renouvelle le cookie quand il lui reste moins de `session_renew_below_days` jours.
    """
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise unauthorized()
    claims = decode_session_token(token)
    if claims is None:
        raise unauthorized()
    user = await db.get(User, claims.user_id)
    if user is None or user.session_version != claims.version or user.disabled_at is not None:
        raise unauthorized()
    renew_below = timedelta(days=get_settings().session_renew_below_days)
    if claims.expires_at - utcnow() < renew_below:
        set_session_cookie(response, user)
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


async def require_admin(user: CurrentUser) -> User:
    if user.role != UserRole.ADMIN:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="réservé aux admins")
    return user


AdminUser = Annotated[User, Depends(require_admin)]
