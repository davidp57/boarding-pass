"""Routes réservées aux admins : comptes, invitations, liens de réinitialisation."""

from datetime import timedelta

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import delete, select, update

from backend.api.deps import AdminUser, DbSession, unauthorized
from backend.config import get_settings
from backend.database import utcnow
from backend.models.event import Event
from backend.models.user import Invitation, ResetLink, User
from backend.schemas.auth import AdminUserRead, InvitationCreate, InvitationRead, OneTimeLink
from backend.services.accounts import LAST_ADMIN, delete_account, disable_account, hold_admin
from backend.services.auth import new_token

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/users")
async def list_users(_admin: AdminUser, db: DbSession) -> list[AdminUserRead]:
    # `seq` suit l'ordre d'arrivée : le dernier donne la date sans relire tout le journal
    last_activity = (
        select(Event.received_at)
        .where(Event.user_id == User.id)
        .order_by(Event.seq.desc())
        .limit(1)
        .scalar_subquery()
    )
    rows = await db.execute(select(User, last_activity).order_by(User.username))
    return [
        AdminUserRead(
            id=user.id,
            public_id=user.public_id,
            username=user.username,
            role=user.role,
            created_at=user.created_at,
            disabled_at=user.disabled_at,
            last_activity_at=received_at,
        )
        for user, received_at in rows
    ]


async def _other_user(user_id: int, admin: User, db: DbSession) -> User:
    """Le compte visé ; 404 s'il n'existe pas, 409 si c'est celui de l'admin lui-même.

    Son propre compte se supprime dans « Mon compte », avec le mot de passe ; le désactiver
    enfermerait l'admin dehors.
    """
    if user_id == admin.id:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="ton propre compte")
    user = await db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="compte inconnu")
    return user


@router.post("/users/{user_id}/disable", status_code=status.HTTP_204_NO_CONTENT)
async def disable_user(user_id: int, admin: AdminUser, db: DbSession) -> None:
    """Ferme les sessions du compte et refuse sa connexion. Ses données restent."""
    await _other_user(user_id, admin, db)
    if not await disable_account(db, user_id):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=LAST_ADMIN)


@router.post("/users/{user_id}/enable", status_code=status.HTTP_204_NO_CONTENT)
async def enable_user(user_id: int, admin: AdminUser, db: DbSession) -> None:
    await _other_user(user_id, admin, db)
    await db.execute(update(User).where(User.id == user_id).values(disabled_at=None))
    await db.commit()


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(user_id: int, admin: AdminUser, db: DbSession) -> None:
    """Supprime le compte et toutes ses données."""
    await _other_user(user_id, admin, db)
    if not await delete_account(db, user_id):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=LAST_ADMIN)


@router.get("/invitations")
async def list_invitations(_admin: AdminUser, db: DbSession) -> list[InvitationRead]:
    """Invitations qui peuvent encore servir, la plus récente d'abord."""
    pending = await db.scalars(
        select(Invitation)
        .where(Invitation.used_at.is_(None), Invitation.expires_at > utcnow())
        .order_by(Invitation.created_at.desc(), Invitation.id.desc())
    )
    return [InvitationRead.model_validate(i, from_attributes=True) for i in pending]


@router.delete("/invitations/{invitation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_invitation(invitation_id: int, _admin: AdminUser, db: DbSession) -> None:
    """Retire une invitation pas encore utilisée ; son lien ne sert plus."""
    deleted = await db.execute(
        delete(Invitation).where(Invitation.id == invitation_id, Invitation.used_at.is_(None))
    )
    await db.commit()
    if deleted.rowcount != 1:  # type: ignore[attr-defined]
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="invitation inconnue")


@router.post("/invitations", status_code=status.HTTP_201_CREATED)
async def create_invitation(
    admin: AdminUser, db: DbSession, body: InvitationCreate | None = None
) -> OneTimeLink:
    if not await hold_admin(db, admin):
        raise unauthorized()
    role = (body or InvitationCreate()).role
    token, token_hash = new_token()
    expires_at = utcnow() + timedelta(days=get_settings().invitation_days)
    db.add(Invitation(token_hash=token_hash, role=role, created_by=admin.id, expires_at=expires_at))
    await db.commit()
    return OneTimeLink(token=token, expires_at=expires_at)


@router.post("/users/{user_id}/reset-link", status_code=status.HTTP_201_CREATED)
async def create_reset_link(user_id: int, admin: AdminUser, db: DbSession) -> OneTimeLink:
    if not await hold_admin(db, admin):
        raise unauthorized()
    user = await db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="compte inconnu")
    if user.disabled_at is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="compte désactivé")
    # Un seul lien en cours par compte : le nouveau remplace les précédents non utilisés
    await db.execute(
        delete(ResetLink).where(ResetLink.user_id == user_id, ResetLink.used_at.is_(None))
    )
    token, token_hash = new_token()
    expires_at = utcnow() + timedelta(hours=get_settings().reset_link_hours)
    db.add(ResetLink(token_hash=token_hash, user_id=user_id, expires_at=expires_at))
    await db.commit()
    return OneTimeLink(token=token, expires_at=expires_at)
