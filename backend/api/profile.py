"""Profil de l'apprenant connecté."""

from fastapi import APIRouter
from sqlalchemy.ext.asyncio import AsyncSession

from backend.api.deps import CurrentUser, DbSession
from backend.database import utcnow
from backend.models.profile import Profile
from backend.models.user import User
from backend.schemas.profile import ProfileData, ProfileRead, ProfileUpdate

router = APIRouter(prefix="/profile", tags=["profile"])


async def _get_or_create(db: AsyncSession, user: User) -> Profile:
    profile = await db.get(Profile, user.id)
    if profile is None:
        profile = Profile(user_id=user.id)
        db.add(profile)
        await db.flush()
    return profile


def _read(profile: Profile) -> ProfileRead:
    return ProfileRead.model_validate(profile, from_attributes=True)


@router.get("")
async def get_profile(user: CurrentUser, db: DbSession) -> ProfileRead:
    profile = await _get_or_create(db, user)
    await db.commit()
    return _read(profile)


@router.put("")
async def put_profile(body: ProfileUpdate, user: CurrentUser, db: DbSession) -> ProfileRead:
    """Remplace le profil si la modification reçue est plus récente que celle stockée.

    Une modification plus ancienne (un appareil resté hors ligne) est ignorée, et la réponse
    renvoie le profil qui fait foi. Une horloge d'appareil en avance est ramenée à l'heure du
    serveur, pour qu'elle ne gagne pas toutes les écritures suivantes.
    """
    profile = await _get_or_create(db, user)
    updated_at = min(body.updated_at, utcnow())
    if updated_at > profile.updated_at:
        for name in ProfileData.model_fields:
            value = getattr(body, name)
            if name == "rewards":
                value = [reward.model_dump() for reward in body.rewards]
            setattr(profile, name, value)
        profile.updated_at = updated_at
    await db.commit()
    return _read(profile)
