"""Connexion, inscription sur invitation, réinitialisation, et le compte de la session."""

from fastapi import APIRouter, HTTPException, Request, Response, status
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from backend.api.deps import (
    CurrentUser,
    DbSession,
    clear_session_cookie,
    set_session_cookie,
    unauthorized,
)
from backend.database import utcnow
from backend.models.user import Invitation, ResetLink, User
from backend.schemas.auth import (
    AccountDeletion,
    AccountStatus,
    LoginRequest,
    PasswordChange,
    RegisterRequest,
    ResetRequest,
    UserRead,
)
from backend.services.accounts import LAST_ADMIN, create_user, delete_account, renew_sessions
from backend.services.auth import (
    burn_password_check,
    hash_password,
    hash_token,
    is_usable,
    token_matches,
    verify_password,
)
from backend.services.passwords import USERNAME_REFUSED, USERNAME_REFUSED_MESSAGE, is_username
from backend.services.rate_limit import login_limiter

router = APIRouter(prefix="/auth", tags=["auth"])

_INVALID_INVITATION = "invitation invalide, expirée ou déjà utilisée"
_INVALID_RESET = "lien de réinitialisation invalide, expiré ou déjà utilisé"
# Lu par le front, qui le distingue d'une session perdue : les deux répondent 401
_WRONG_PASSWORD = "mot de passe incorrect"


async def _usable_link[L: (Invitation, ResetLink)](
    db: AsyncSession, model: type[L], token: str
) -> L | None:
    """Le lien à usage unique de ce jeton, ou None s'il est inconnu, expiré ou déjà utilisé."""
    link = await db.scalar(select(model).where(model.token_hash == hash_token(token)))
    if (
        link is None
        or not token_matches(token, link.token_hash)
        or not is_usable(link.expires_at, link.used_at)
    ):
        return None
    return link


def _client_ip(request: Request) -> str:
    # uvicorn tourne avec --proxy-headers : l'adresse vient de X-Forwarded-For posé par Caddy
    return request.client.host if request.client else "inconnue"


def _acquire_attempt(ip: str, username: str) -> None:
    """Compte un essai de mot de passe ; 429 quand il y en a eu trop."""
    wait = login_limiter.acquire(ip, username)
    if wait:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="trop de tentatives, réessayer plus tard",
            headers={"Retry-After": str(wait)},
        )


async def _confirm_password(request: Request, user: User, password: str) -> None:
    """Redemande le mot de passe du compte connecté, compté comme un essai de connexion."""
    ip = _client_ip(request)
    _acquire_attempt(ip, user.username)
    if not await verify_password(password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=_WRONG_PASSWORD)
    login_limiter.release_success(ip, user.username)


def _refuse_username(password: str, username: str) -> None:
    """422 pour un mot de passe égal à l'identifiant, sous la forme des erreurs de validation."""
    if is_username(password, username):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=[{"type": USERNAME_REFUSED, "msg": USERNAME_REFUSED_MESSAGE}],
        )


@router.post("/login")
async def login(
    body: LoginRequest, request: Request, response: Response, db: DbSession
) -> UserRead:
    ip = _client_ip(request)
    _acquire_attempt(ip, body.username)
    user = await db.scalar(select(User).where(User.username == body.username))
    if user is None:
        await burn_password_check(body.password)
        ok = False
    else:
        ok = await verify_password(body.password, user.password_hash)
    # Un compte désactivé répond comme un mauvais mot de passe : rien ne dit qu'il existe
    if user is None or not ok or user.disabled_at is not None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="identifiant ou mot de passe incorrect",
        )
    login_limiter.release_success(ip, body.username)
    set_session_cookie(response, user)
    return UserRead.model_validate(user, from_attributes=True)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(response: Response) -> None:
    """Efface le cookie de cet appareil. Les autres restent connectés (voir `/logout-others`)."""
    clear_session_cookie(response)


@router.get("/me")
async def me(user: CurrentUser) -> UserRead:
    return UserRead.model_validate(user, from_attributes=True)


@router.post("/password")
async def change_password(
    body: PasswordChange, request: Request, response: Response, user: CurrentUser, db: DbSession
) -> UserRead:
    """Change le mot de passe. Les autres appareils sont déconnectés, celui-ci reçoit un cookie."""
    _refuse_username(body.new_password, user.username)
    await _confirm_password(request, user, body.current_password)
    password_hash = await hash_password(body.new_password)
    if not await renew_sessions(db, user, password_hash=password_hash):
        raise unauthorized()
    set_session_cookie(response, user)
    return UserRead.model_validate(user, from_attributes=True)


@router.post("/logout-others")
async def logout_others(response: Response, user: CurrentUser, db: DbSession) -> UserRead:
    """Ferme les sessions des autres appareils ; celui-ci reçoit un cookie neuf."""
    if not await renew_sessions(db, user):
        raise unauthorized()
    set_session_cookie(response, user)
    return UserRead.model_validate(user, from_attributes=True)


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
async def delete_me(
    body: AccountDeletion, request: Request, response: Response, user: CurrentUser, db: DbSession
) -> None:
    """Supprime le compte de la session et toutes ses données."""
    await _confirm_password(request, user, body.password)
    if not await delete_account(db, user.id):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=LAST_ADMIN)
    clear_session_cookie(response)


@router.get("/accounts/{public_id}")
async def account_status(public_id: str, db: DbSession) -> AccountStatus:
    """Dit si ce compte existe encore, sans session.

    Sert à l'appareil dont la demande de suppression n'a pas reçu de réponse : il n'efface sa
    base locale que sur un « non » explicite. L'identifiant public est un UUID aléatoire, que
    seuls connaissent les appareils du compte et le serveur.
    """
    found = await db.scalar(select(User.id).where(User.public_id == public_id))
    return AccountStatus(exists=found is not None)


@router.get("/invitations/{token}", status_code=status.HTTP_204_NO_CONTENT)
async def check_invitation(token: str, db: DbSession) -> None:
    """Dit si l'invitation peut encore servir, sans la consommer ni rien dire de plus."""
    if await _usable_link(db, Invitation, token) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)


@router.get("/reset-links/{token}", status_code=status.HTTP_204_NO_CONTENT)
async def check_reset_link(token: str, db: DbSession) -> None:
    """Dit si le lien de réinitialisation peut encore servir, sans le consommer."""
    if await _usable_link(db, ResetLink, token) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(body: RegisterRequest, response: Response, db: DbSession) -> UserRead:
    _refuse_username(body.password, body.username)
    invitation = await _usable_link(db, Invitation, body.token)
    if invitation is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=_INVALID_INVITATION)
    if await db.scalar(select(User.id).where(User.username == body.username)) is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="identifiant déjà pris")

    # Consommation atomique : de deux requêtes simultanées, une seule passe
    now = utcnow()
    consumed = await db.execute(
        update(Invitation)
        .where(
            Invitation.id == invitation.id,
            Invitation.used_at.is_(None),
            Invitation.expires_at > now,
        )
        .values(used_at=now)
    )
    if consumed.rowcount != 1:  # type: ignore[attr-defined]
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=_INVALID_INVITATION)
    try:
        user = await create_user(db, body.username, body.password, invitation.role)
    except IntegrityError:
        # Identifiant pris entre la vérification et l'insertion : rien n'est gardé
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="identifiant déjà pris"
        ) from None
    await db.execute(
        update(Invitation).where(Invitation.id == invitation.id).values(used_by=user.id)
    )
    await db.commit()
    set_session_cookie(response, user)
    return UserRead.model_validate(user, from_attributes=True)


@router.post("/reset")
async def reset_password(body: ResetRequest, response: Response, db: DbSession) -> UserRead:
    link = await _usable_link(db, ResetLink, body.token)
    if link is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=_INVALID_RESET)
    user = await db.get(User, link.user_id)
    if user is None or user.disabled_at is not None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=_INVALID_RESET)
    # Avant de consommer le lien : un mot de passe refusé laisse réessayer
    _refuse_username(body.password, user.username)
    now = utcnow()
    consumed = await db.execute(
        update(ResetLink)
        .where(ResetLink.id == link.id, ResetLink.used_at.is_(None), ResetLink.expires_at > now)
        .values(used_at=now)
    )
    if consumed.rowcount != 1:  # type: ignore[attr-defined]
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=_INVALID_RESET)
    # Relu maintenant que cette requête tient l'écriture : sinon, une fermeture des sessions
    # arrivée depuis la première lecture porterait le même numéro que celle-ci
    await db.refresh(user)
    user.password_hash = await hash_password(body.password)
    # Toutes les sessions ouvertes avec l'ancien mot de passe tombent
    user.session_version += 1
    await db.commit()
    set_session_cookie(response, user)
    return UserRead.model_validate(user, from_attributes=True)
