"""Routes réservées aux admins : comptes, invitations, liens de réinitialisation."""

from datetime import timedelta

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import delete, select

from backend.api.deps import AdminUser, DbSession
from backend.config import get_settings
from backend.database import utcnow
from backend.models.user import Invitation, ResetLink, User
from backend.schemas.auth import InvitationCreate, OneTimeLink, UserRead
from backend.services.auth import new_token

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/users")
async def list_users(_admin: AdminUser, db: DbSession) -> list[UserRead]:
    users = await db.scalars(select(User).order_by(User.username))
    return [UserRead.model_validate(u, from_attributes=True) for u in users]


@router.post("/invitations", status_code=status.HTTP_201_CREATED)
async def create_invitation(
    admin: AdminUser, db: DbSession, body: InvitationCreate | None = None
) -> OneTimeLink:
    role = (body or InvitationCreate()).role
    token, token_hash = new_token()
    expires_at = utcnow() + timedelta(days=get_settings().invitation_days)
    db.add(Invitation(token_hash=token_hash, role=role, created_by=admin.id, expires_at=expires_at))
    await db.commit()
    return OneTimeLink(token=token, expires_at=expires_at)


@router.post("/users/{user_id}/reset-link", status_code=status.HTTP_201_CREATED)
async def create_reset_link(user_id: int, _admin: AdminUser, db: DbSession) -> OneTimeLink:
    if await db.get(User, user_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="compte inconnu")
    # Un seul lien en cours par compte : le nouveau remplace les précédents non utilisés
    await db.execute(
        delete(ResetLink).where(ResetLink.user_id == user_id, ResetLink.used_at.is_(None))
    )
    token, token_hash = new_token()
    expires_at = utcnow() + timedelta(hours=get_settings().reset_link_hours)
    db.add(ResetLink(token_hash=token_hash, user_id=user_id, expires_at=expires_at))
    await db.commit()
    return OneTimeLink(token=token, expires_at=expires_at)
